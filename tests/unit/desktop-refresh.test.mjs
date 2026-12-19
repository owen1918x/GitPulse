import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { refreshQueue } from '../../scripts/desktop/dev-refresh.mjs';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it('首次构建失败后等待下一次保存，重新构建整个桌面应用', async () => {
  const failure = vi.fn();
  const build = vi.fn().mockRejectedValueOnce(new Error('syntax'));
  const queue = refreshQueue(build, failure);
  await queue.start();
  await vi.advanceTimersByTimeAsync(5000);
  expect(build).toHaveBeenCalledTimes(1);
  expect(failure).toHaveBeenCalledTimes(1);
  queue.changed('packages', 'shared/index.ts');
  await vi.runAllTimersAsync();
  expect(build).toHaveBeenLastCalledWith(new Set(['main', 'service']));
});

it('启动中保存的 API、预加载和后台入口不会漏掉，关闭后取消待处理构建', async () => {
  const build = vi.fn();
  const queue = refreshQueue(build, vi.fn());
  const startup = queue.start();
  queue.changed('apps/server/src', 'app.ts');
  queue.changed('apps/desktop/src', 'main\\service-worker.ts');
  queue.changed('apps/desktop/src', 'preload.ts');
  await startup;
  await vi.runAllTimersAsync();
  expect(build).toHaveBeenCalledTimes(2);
  expect(build).toHaveBeenLastCalledWith(new Set(['service', 'preload']));
  queue.changed('apps/desktop/src', 'main/index.ts');
  queue.close();
  await vi.runAllTimersAsync();
  expect(build).toHaveBeenCalledTimes(2);
});

it('批次失败时合并其间新保存的共享包，忽略依赖缓存', async () => {
  const build = vi.fn();
  const queue = refreshQueue(build, vi.fn());
  await queue.start();
  build.mockImplementationOnce(async () => {
    queue.changed('packages', 'shared/index.ts');
    throw new Error('syntax');
  });
  queue.changed('apps/desktop/src', 'main/index.ts');
  await vi.runAllTimersAsync();
  expect(build).toHaveBeenLastCalledWith(new Set(['service', 'main']));
  queue.changed('packages', 'database/node_modules/a/index.js');
  await vi.runAllTimersAsync();
  expect(build).toHaveBeenCalledTimes(3);
});
