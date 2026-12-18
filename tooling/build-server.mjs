import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

// Runtime libraries resolve from the root manifest. Workspace TypeScript is bundled.
async function buildServer() {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  await build({
    entryPoints: {
      'server': 'apps/server/src/main.ts',
      'git-worker': 'packages/git-engine/git-worker.ts',
    },
    platform: 'node',
    target: 'node22',
    bundle: true,
    format: 'esm',
    external: Object.keys(manifest.dependencies),
    outdir: 'dist',
    outExtension: { '.js': '.mjs' },
  });
}
void buildServer();
