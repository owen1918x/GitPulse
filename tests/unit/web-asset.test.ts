import { expect, it } from 'vitest';
import { webAsset } from '../../apps/desktop/src/main/web-asset';

it('桌面静态资源仅允许入口、图标和单层 Vite 样式、脚本与字体', () => {
  expect(webAsset('/')?.name).toBe('index.html');
  expect(webAsset('/mark.svg')?.type).toBe('image/svg+xml');
  expect(webAsset('/assets/index.A-B_1.js')?.type).toBe('text/javascript');
  expect(webAsset('/assets/view.css')?.name).toBe('assets/view.css');
  expect(webAsset('/assets/OpenAISans-Regular.woff2')?.type).toBe('font/woff2');
  expect(webAsset('/assets/HarmonyOS_Sans_SC_Regular-A1.ttf')?.type).toBe('font/ttf');
  for (const path of ['/assets/onig.wasm', '/assets/a.mjs', '/api/state', '/main.mjs', '/assets/.env.js', '/assets/../app.js', '/assets/%2f.js', '/assets/a\\b.js', '/assets/view.js.map', '/assets/test:foo.js'])
    expect(webAsset(path)).toBeUndefined();
});
