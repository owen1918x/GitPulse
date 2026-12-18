import { createRequire } from 'node:module';
import { join } from 'node:path';
import process from 'node:process';

// Use the same ASAR reader as the current packager.
const require = createRequire(import.meta.url);
export const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
export const archivePath = target => join(target, process.platform === 'darwin' ? 'Contents/Resources' : 'resources', 'app.asar');
