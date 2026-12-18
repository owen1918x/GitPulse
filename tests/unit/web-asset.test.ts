import { expect, it } from 'vitest';
import { webAsset } from '../../apps/desktop/src/main/web-asset';

it('桌面静态资源仅允许入口、图标和单层 Vite 样式及脚本', () => {
  expect(webAsset('/')?.name).toBe('index.html');
  expect(webAsset('/mark.svg')?.type).toBe('image/svg+xml');
  expect(webAsset('/assets/index.A-B_1.js')?.type).toBe('text/javascript');
  expect(webAsset('/assets/view.css')?.name).toBe('assets/view.css');
  for (const path of ['/api/state', '/main.mjs', '/assets/.env.js', '/assets/../app.js', '/assets/%2f.js', '/assets/a\\b.js', '/assets/view.js.map', '/assets/test:foo.js'])
    expect(webAsset(path)).toBeUndefined();
});
