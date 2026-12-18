import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { executable } from './output.mjs';

const [, , mode, ...args] = process.argv;
let command = executable;
if (mode === 'dev') {
  const { default: electron } = await import('electron');
  const { buildApplication } = await import('./build.mjs');
  const app = resolve('.local/dev-build/application');
  process.env.GITPULSE_HOME ||= resolve('.local/dev-desktop');
  await buildApplication(app);
  args.unshift(app, `--user-data-dir=${resolve(process.env.GITPULSE_HOME, 'profile')}`);
  command = electron;
}
else if (!existsSync(command)) {
  throw new Error('未找到桌面程序。请先运行 pnpm build 和 pnpm build:desktop，或直接运行 pnpm dev:desktop');
}
delete process.env.ELECTRON_RUN_AS_NODE;
const child = spawn(command, args, { stdio: 'inherit' });
child.once('exit', code => process.exitCode = code ?? 1);
