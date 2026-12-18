import { Buffer } from 'node:buffer';
import { createHash, createPublicKey, sign, verify } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import process from 'node:process';
import { installerName, patchName } from '../../apps/desktop/src/installer.ts';
import { assertBuildIdentity } from './build-identity.mjs';
import { outputDir, target } from './output.mjs';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const require = createRequire(import.meta.url);
const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
const archive = join(target, process.platform === 'darwin' ? 'Contents/Resources' : 'resources', 'app.asar');
assertBuildIdentity(JSON.parse(asar.extractFile(archive, 'package.json')), version);
const file = installerName(version, process.arch, process.platform);
const sha256 = createHash('sha256')
  .update(await readFile(join(outputDir, file)))
  .digest('hex');
let patch;
if (process.platform === 'win32') {
  const data = await readFile(archive);
  patch = {
    file: patchName(version, process.arch),
    electron: require('electron/package.json').version,
    sha256: createHash('sha256').update(data).digest('hex'),
  };
  await writeFile(join(outputDir, patch.file), data);
}
const payload = JSON.stringify({ version, file, sha256, patch });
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
