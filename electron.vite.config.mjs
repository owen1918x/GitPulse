import process from 'node:process';
import { defineConfig } from 'electron-vite';

import { buildSync } from 'esbuild';

const helper = buildSync({
  entryPoints: ['apps/desktop/src/main/update-helper.ts'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  minify: true,
}).outputFiles[0].text;
export default defineConfig({
  main: {
    define: { __WINDOWS_HELPER__: JSON.stringify(helper), __UPDATE_PUBLIC_KEY__: JSON.stringify(process.env.GITPULSE_UPDATE_PUBLIC_KEY || '') },
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: 'apps/desktop/src/main/index.ts',
        external: ['@gitpulse/server'],
        output: { format: 'es', entryFileNames: 'main.mjs' },
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: 'apps/desktop/src/preload.ts',
        output: { format: 'cjs', entryFileNames: 'preload.cjs' },
      },
    },
  },
});
