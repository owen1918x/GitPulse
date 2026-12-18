// Preview-only bundle. Never imported by the application or the desktop runtime.
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { writeFile, mkdir } from 'node:fs/promises';
const root = fileURLToPath(new URL('.', import.meta.url));
const desktop = process.argv.includes('--desktop');
const out = new URL('../../../docs/preview/', import.meta.url);
const result = await build({
  root,
  define: { 'process.env.NODE_ENV': '"production"' },
  configFile: false,
  publicDir: false,
  plugins: [vue()],
  build: {
    write: false,
    lib: {
      entry: root + (desktop ? 'desktop/main.js' : 'main.js'),
      name: 'PulseReview',
      formats: ['iife'],
    },
    cssCodeSplit: false,
  },
});
const files = (Array.isArray(result) ? result[0] : result).output;
const js = files.find(f => f.type === 'chunk').code.replaceAll('</script', '<\\/script');
const css = files.find(f => f.fileName.endsWith('.css')).source;
await mkdir(out, { recursive: true });
await writeFile(
  new URL(desktop ? 'desktop.html' : 'index.html', out),
  `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GitPulse · 设计预览</title><style>${css}</style><div id="app"></div><script>${js}</script></html>`,
);
