import { join, resolve } from 'node:path';
import process from 'node:process';

export const mac = process.platform === 'darwin';
if (!mac && process.platform !== 'win32')
  throw new Error('请在 Windows 或 macOS 上运行');
export const outputDir = resolve(process.env.GITPULSE_RELEASE_DIR || 'release');
export const target = join(outputDir, mac ? 'GitPulse.app' : `GitPulse-win-${process.arch}`);
export const executable = join(target, mac ? 'Contents/MacOS/GitPulse' : 'git-statistics.exe');
