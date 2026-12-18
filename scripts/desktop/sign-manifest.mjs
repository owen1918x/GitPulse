import { Buffer } from 'node:buffer';
import { createHash, createPublicKey, sign, verify } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { installerName } from '../../apps/desktop/src/installer.ts';
import { outputDir } from './output.mjs';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const file = installerName(version, process.arch, process.platform);
const sha256 = createHash('sha256')
  .update(await readFile(join(outputDir, file)))
  .digest('hex');
const payload = JSON.stringify({ version, file, sha256 });
const signature = sign(null, Buffer.from(payload), {
  key: Buffer.from(process.env.GITPULSE_SIGNING_KEY, 'base64'),
  format: 'der',
  type: 'pkcs8',
});
const key = createPublicKey({
  key: Buffer.from(process.env.GITPULSE_UPDATE_PUBLIC_KEY, 'base64'),
  format: 'der',
  type: 'spki',
});
if (key.asymmetricKeyType !== 'ed25519' || !verify(null, Buffer.from(payload), key, signature))
  throw new Error('更新密钥不匹配');
await writeFile(
  join(outputDir, `gitpulse-${process.platform}-${process.arch}.json`),
  JSON.stringify({ payload, signature: signature.toString('base64') }),
);
