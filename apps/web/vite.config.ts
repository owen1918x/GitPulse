import process from 'node:process';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [vue(), tailwindcss()],
  optimizeDeps: {
    exclude: ['@pierre/diffs/worker/worker-portable.js', '@pierre/diffs/worker/worker.js'],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/': {
        target: `http://127.0.0.1:${process.env.GITPULSE_PORT || 43127}`,
        // Preserve the browser's host and origin for Fastify's local-only policy.
        changeOrigin: false,
      },
    },
  },
  build: { outDir: '../../dist/web', emptyOutDir: true, chunkSizeWarningLimit: 1400 },
});
