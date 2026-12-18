import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { expect, it } from 'vitest';
import { checkDownload, verifyManifest } from '../../apps/desktop/src/main/update-policy';

const keys = generateKeyPairSync('ed25519');
const key = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const content = Buffer.from('fixture');
const payload = JSON.stringify({
  file: 'GitPulse-Setup-1.10.0-x64.exe',
  version: '1.10.0',
  sha256: createHash('sha256').update(content).digest('hex'),
});
const raw = JSON.stringify({
  payload,
  signature: sign(null, Buffer.from(payload), keys.privateKey).toString('base64'),
});
it('仅允许与本机匹配且已签名的较新版本', () => {
  const r = verifyManifest(raw, key, 'win32', 'x64', '1.9.0');
  expect(r?.version).toBe('1.10.0');
  expect(verifyManifest(raw, key, 'win32', 'x64', '2.0.0')).toBeNull();
  expect(() => verifyManifest(raw, key, 'darwin', 'x64', '1.0.0')).toThrow();
  expect(() => verifyManifest(raw, key, 'win32', 'arm64', '1.0.0')).toThrow();
  expect(() => verifyManifest(raw.replace('1.10', '1.11'), key, 'win32', 'x64', '1.0.0')).toThrow();
  if (!r)
    throw new Error('版本缺失');
  checkDownload(content, r);
  expect(() => checkDownload(Buffer.from('truncated'), r)).toThrow();
});
