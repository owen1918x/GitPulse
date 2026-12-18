import { Buffer } from 'node:buffer';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { installerName, patchName } from '../installer.ts';

export interface Release {
  version: string
  file: string
  sha256: string
  patch?: { file: string, sha256: string, electron: string }
}
function parseVersion(version: string) {
  if (!/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(version))
    throw new Error('版本格式无效');
  return version.split('.').map(Number);
}
export function newerVersion(version: string, installed: string) {
  const current = parseVersion(installed);
  const delta = parseVersion(version)
    .map((v, i) => v - current[i])
    .find(n => n !== 0);
  return delta !== undefined && delta > 0;
}
export function verifyManifest(
  raw: string,
  key: string,
  platform: string,
  arch: string,
  installed: string,
): Release | null {
  const { payload, signature } = JSON.parse(raw);
  if (typeof payload !== 'string' || typeof signature !== 'string' || !key)
    throw new Error('更新清单无效');
  const publicKey = createPublicKey({
    key: Buffer.from(key, 'base64'),
    format: 'der',
    type: 'spki',
  });
  if (
    publicKey.asymmetricKeyType !== 'ed25519'
    || !verify(null, Buffer.from(payload), publicKey, Buffer.from(signature, 'base64'))
  ) {
    throw new Error('更新签名不匹配');
  }
  const { file, version, sha256, patch } = JSON.parse(payload);
  if (
    typeof version !== 'string'
    || typeof sha256 !== 'string'
    || !/^[a-f0-9]{64}$/.test(sha256)
    || file !== installerName(version, arch, platform)
  ) {
    throw new Error('更新目标无效');
  }
  if (patch !== undefined && (
    platform !== 'win32' || !patch
    || patch.file !== patchName(version, arch)
    || typeof patch.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(patch.sha256)
    || typeof patch.electron !== 'string' || !/^\d+\.\d+\.\d+$/.test(patch.electron)
  )) {
    throw new Error('更新资源无效');
  }
  return newerVersion(version, installed) ? { file, version, sha256, patch } : null;
}
export function checkDownload(data: Uint8Array, release: Pick<Release, 'sha256'>) {
  if (createHash('sha256').update(data).digest('hex') !== release.sha256)
    throw new Error('安装包校验失败，当前版本保持不变');
}
