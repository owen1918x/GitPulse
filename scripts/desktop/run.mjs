import { spawn } from 'node:child_process';
import process from 'node:process';
import { checkDataPaths } from './data-paths.mjs';
import { executable } from './output.mjs';

const [, , mode, ...args] = process.argv;
delete process.env.ELECTRON_RUN_AS_NODE;
checkDataPaths(mode === 'dev', args, process.env.GITPULSE_HOME);
if (mode === 'dev') {
  const { develop } = await import('./develop.mjs');
  await develop(args);
}
else {
  const { ensurePackaged } = await import('./freshness.mjs');
  await ensurePackaged();
  const child = spawn(executable, args, { stdio: 'inherit' });
  child.once('exit', code => process.exitCode = code ?? 1);
}
