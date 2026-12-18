import process from 'node:process';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    define: { __UPDATE_PUBLIC_KEY__: JSON.stringify(process.env.GITPULSE_UPDATE_PUBLIC_KEY || '') },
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
