import process from 'node:process';
import { buildApplication, buildService } from './build.mjs';

const [, , mode, dir] = process.argv;
if (mode === 'service')
  await buildService(dir);
else
  await buildApplication(dir, { webDir: null });
