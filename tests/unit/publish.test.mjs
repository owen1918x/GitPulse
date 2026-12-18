import { Buffer } from 'node:buffer';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { assets, releaseHistory, validateVersion } from '../../scripts/desktop/publish.mjs';

it('稳定发行只允许规范的递增三段版本', () => {
  validateVersion('1.10.0', '1.9.99');
  for (const v of ['1.2.3', '1.2.2', '01.2.4', '1.2.4-beta', 'v1.2.4', '../1.2.4'])
    expect(() => validateVersion(v, '1.2.3')).toThrow();
});

it('发布前核对签名、目标平台、版本及完整包和更新包内容', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gitpulse-publish-'));
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const file = 'GitPulse-Setup-1.0.0-x64.exe';
  const patch = 'GitPulse-Update-1.0.0-x64.asar';
  const manifest = join(dir, 'gitpulse-win32-x64.json');
  const hash = name => createHash('sha256').update(name).digest('hex');
  const payload = JSON.stringify({ version: '1.0.0', file, sha256: hash(file), patch: { file: patch, sha256: hash(patch), electron: '39.8.10' } });
  const signature = sign(null, Buffer.from(payload), privateKey).toString('base64');
  const check = () => assets(dir, '1.0.0', key);
  try {
    for (const name of [file, patch]) await writeFile(join(dir, name), name);
    await writeFile(manifest, JSON.stringify({ payload, signature }));
    const mac = ['arm64', 'x64'].map(arch => ({
      manifest: join(dir, `gitpulse-darwin-${arch}.json`),
      file: `GitPulse-Setup-1.0.0-${arch}.dmg`,
    }));
    for (const item of mac) {
      await expect(check()).rejects.toMatchObject({ code: 'ENOENT' });
      const data = JSON.stringify({ version: '1.0.0', file: item.file, sha256: hash(item.file) });
      await writeFile(item.manifest, JSON.stringify({ payload: data, signature: sign(null, Buffer.from(data), privateKey).toString('base64') }));
      await writeFile(join(dir, item.file), item.file);
    }
    expect((await check()).size).toBe(7);
    await expect(assets(dir, '1.0.1', key)).rejects.toThrow();
    for (const name of [file, patch, ...mac.map(item => item.file)]) {
      await writeFile(join(dir, name), 'incomplete');
      await expect(check()).rejects.toThrow();
      await writeFile(join(dir, name), name);
    }
    const arm = await readFile(mac[0].manifest);
    await writeFile(mac[0].manifest, await readFile(mac[1].manifest));
    await expect(check()).rejects.toThrow('更新目标无效');
    await writeFile(mac[0].manifest, JSON.stringify({ payload, signature: '' }));
    await expect(check()).rejects.toThrow('更新签名不匹配');
    await writeFile(mac[0].manifest, arm);
    const invalid = payload.replace('39.8.10', 'latest');
    await writeFile(manifest, JSON.stringify({ payload: invalid, signature: sign(null, Buffer.from(invalid), privateKey).toString('base64') }));
    await expect(check()).rejects.toThrow('更新资源无效');
    await writeFile(manifest, JSON.stringify({ payload, signature: '' }));
    await expect(check()).rejects.toThrow();
  }
  finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('草稿占满第一页时继续检查历史稳定版', () => {
  const history = releaseHistory(url => url.endsWith('page=1') ? Array.from({ length: 100 }, () => ({ draft: true })) : [{ tag_name: 'v1.0.0' }]);
  expect(history.at(-1)?.tag_name).toBe('v1.0.0');
});
