import { generateKeyPairSync } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { assertBuildIdentity, updateKeyHash } from '../../scripts/desktop/build-identity.mjs';
import { checkArchive } from '../../scripts/desktop/check-package.mjs';

const require = createRequire(import.meta.url);
const { createPackage } = createRequire(require.resolve('@electron/packager'))('@electron/asar');

it('安装包只接受当前版本和相同更新公钥的桌面产物', () => {
  const key = () => generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const publicKey = key();
  const pkg = { version: '1.0.0', updateKeyHash: updateKeyHash(publicKey) };
  assertBuildIdentity(pkg, '1.0.0', publicKey);
  assertBuildIdentity({ ...pkg, updateKeyHash: '' }, '1.0.0', '');
  expect(() => assertBuildIdentity(pkg, '1.0.1', publicKey)).toThrow('版本不一致');
  expect(() => assertBuildIdentity(pkg, '1.0.0', key())).toThrow('公钥不一致');
  expect(() => assertBuildIdentity(pkg, '1.0.0', '')).toThrow('公钥不一致');
  expect(() => assertBuildIdentity({ version: pkg.version }, '1.0.0', '')).toThrow('缺少构建标识');
  expect(() => updateKeyHash('invalid')).toThrow('Ed25519');
});

async function fixture(extra, verify) {
  const temp = await mkdtemp(join(tmpdir(), 'gitpulse-package-'));
  try {
    const source = join(temp, 'source');
    const archive = join(temp, 'app.asar');
    await mkdir(join(source, 'web/assets'), { recursive: true });
    const files = {
      'package.json': JSON.stringify({ name: 'gitpulse', main: 'main.mjs', type: 'module' }),
      'main.mjs': 'throw new Error()',
      'git-worker.mjs': 'throw new Error()',
      'service-worker.mjs': 'throw new Error()',
      'web/index.html': '<link href="/assets/app.css"><script src="/assets/app.js"></script>',
      'web/mark.svg': '<svg/>',
      'web/shadcn-vue-LICENSE.txt': 'test',
      'web/HarmonyOS-Sans-LICENSE.txt': 'test',
      'web/assets/app.css': 'body{}',
      'web/assets/app.js': 'void 0',
      ...extra,
    };
    for (const [name, content] of Object.entries(files)) {
      if (content !== null)
        await writeFile(join(source, name), content);
    }
    await createPackage(source, archive);
    verify(() => checkArchive(archive));
  }
  finally {
    await rm(temp, { recursive: true, force: true });
  }
}

it('离线检查完整的应用归档，无需执行桌面入口', () => fixture({}, check => expect(check()).toBe(10)));

it('允许内置字体随前端资源打包', () =>
  fixture({ 'web/assets/sans.woff2': 'font', 'web/assets/math.woff': 'font', 'web/assets/math.ttf': 'font' }, check => expect(check()).toBe(13)));

it('拒绝首页引用缺失的产物', () =>
  fixture({ 'web/assets/app.js': null }, check => expect(check).toThrow('首页入口资源不完整')));

it.each(['web/.env.local', 'web/assets/data.sqlite', 'web/assets/font.otf', 'credentials.json'])(
  '拒绝意外打入归档的 %s',
  name => fixture({ [name]: 'fixture' }, check => expect(check).toThrow('发布清单之外')),
);

it('拒绝缺少索引解析线程的产物', () =>
  fixture({ 'git-worker.mjs': null }, check => expect(check).toThrow('缺少必需文件')));

it('拒绝缺少独立服务线程的产物', () =>
  fixture({ 'service-worker.mjs': null }, check => expect(check).toThrow('缺少必需文件')));
