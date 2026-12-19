import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { build as compile } from 'electron-vite';
import { build } from 'esbuild';
import { updateKeyHash } from './build-identity.mjs';

// Electron loads the app as ESM. Bundled CJS dependencies still require these globals.
const shim = [
  'import {createRequire as gpReq} from \'node:module\';',
  'import {fileURLToPath as gpPath} from \'node:url\';',
  'import {dirname as gpDir} from \'node:path\';',
  'const require=gpReq(import.meta.url),__filename=gpPath(import.meta.url),__dirname=gpDir(__filename);',
].join('\n');

export async function buildApplication(dir, { webDir = 'dist/web' } = {}) {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const pkg = {
    name: 'gitpulse',
    productName: 'GitPulse',
    author: 'GitPulse',
    description: 'GitPulse 桌面工作台',
    updateKeyHash: updateKeyHash(),
    version,
    type: 'module',
    main: 'main.mjs',
  };
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify(pkg));
  if (webDir)
    await cp(webDir, join(dir, 'web'), { recursive: true });
  const outDir = join(dirname(dir), 'electron');
  await compile({
    configFile: 'electron.vite.config.mjs',
    envFile: false,
    ignoreConfigWarning: true,
    build: { outDir, emptyOutDir: false },
  });
  await buildService(dir);
  await build({
    stdin: {
      contents: await readFile(join(outDir, 'main/main.mjs'), 'utf8'),
      resolveDir: join(process.cwd(), 'apps/desktop'),
      sourcefile: 'main.mjs',
    },
    outfile: join(dir, pkg.main),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['electron'],
    // electron-vite may already declare __filename and __dirname.
    banner: { js: 'import { createRequire as gpReq } from \'node:module\'; const require = gpReq(import.meta.url);' },
    legalComments: 'eof',
  });
  await cp(join(outDir, 'preload/preload.cjs'), join(dir, 'preload.cjs'));
  return version;
}

export async function buildService(dir) {
  // Fastify and SQLite are bundled in the service worker only.
  await build({
    entryPoints: ['apps/desktop/src/main/service-worker.ts'],
    outfile: join(dir, 'service-worker.mjs'),
    minify: true,
    keepNames: true,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    banner: { js: shim },
    legalComments: 'eof',
  });
  await build({
    entryPoints: ['packages/git-engine/git-worker.ts'],
    platform: 'node',
    target: 'node22',
    bundle: true,
    format: 'esm',
    outfile: join(dir, 'git-worker.mjs'),
    minify: true,
    keepNames: true,
  });
}
