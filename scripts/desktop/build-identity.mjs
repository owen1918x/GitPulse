import { Buffer } from 'node:buffer';
import { createHash, createPublicKey } from 'node:crypto';
import process from 'node:process';

export function updateKeyHash(value = process.env.GITPULSE_UPDATE_PUBLIC_KEY || '') {
  if (!value)
    return '';
  const bytes = Buffer.from(value, 'base64');
  try {
    const key = createPublicKey({ key: bytes, format: 'der', type: 'spki' });
    if (key.asymmetricKeyType === 'ed25519' && key.export({ format: 'der', type: 'spki' }).toString('base64') === value)
      return createHash('sha256').update(bytes).digest('hex');
  }
  catch {
    // Keep key material out of error diagnostics.
  }
  throw new Error('GITPULSE_UPDATE_PUBLIC_KEY 必须为 Base64 编码的 Ed25519 SPKI 公钥');
}

export function assertBuildIdentity(pkg, version, publicKey) {
  if (pkg.version !== version)
    throw new Error('桌面程序与项目版本不一致，请重新运行 pnpm build 和 pnpm build:desktop');
  if (pkg.updateKeyHash !== updateKeyHash(publicKey))
    throw new Error('桌面程序缺少构建标识或更新公钥不一致，请核对 GITPULSE_UPDATE_PUBLIC_KEY 并重新运行 pnpm build:desktop');
}
