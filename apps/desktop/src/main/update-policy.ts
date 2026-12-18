import { Buffer } from 'node:buffer';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { installerName } from '../installer';

export interface Release {
  version: string
  file: string
  sha256: string
}
function parseVersion(version: string) {
  if (!/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(version))
    throw new Error('版本格式无效');
  return version.split('.').map(Number);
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
  const { file, version, sha256 } = JSON.parse(payload);
  if (
    typeof version !== 'string'
    || typeof sha256 !== 'string'
    || !/^[a-f0-9]{64}$/.test(sha256)
    || file !== installerName(version, arch, platform)
  ) {
    throw new Error('更新目标无效');
  }
  const current = parseVersion(installed);
  const delta = parseVersion(version)
    .map((v, i) => v - current[i])
    .find(n => n !== 0);
  return delta && delta > 0 ? { file, version, sha256 } : null;
}
export function checkDownload(data: Uint8Array, release: Release) {
  if (createHash('sha256').update(data).digest('hex') !== release.sha256)
    throw new Error('安装包校验失败，当前版本保持不变');
}
