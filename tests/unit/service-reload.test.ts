import { expect, it, vi } from 'vitest';
import { reloadable } from '../../apps/desktop/src/main/reloadable';

function fixture(failedId = 0) {
  let counter = 0;
  const close = vi.fn(async () => {});
  const start = vi.fn(() => {
    const id = ++counter;
    const ready = id === failedId ? Promise.reject(new Error('invalid build')) : Promise.resolve(id);
    return { id, ready, close, terminate: close };
  });
  return { service: reloadable(start), start, close };
}

it('热重启等待已受理的请求，新请求只交给新进程', async () => {
  const { service, start, close } = fixture();
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const write = vi.fn(() => pending);
  const before = service.run(write);
  const reload = service.restart();
  const after = service.run(async worker => worker.id);
  await Promise.resolve();
  expect(close).not.toHaveBeenCalled();
  expect(start).toHaveBeenCalledTimes(1);
  finish();
  await Promise.all([before, reload]);
  expect(await after).toBe(2);
  expect(write).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
});

it('热重启失败后下一次构建可恢复且不重放请求', async () => {
  const { service, close } = fixture(2);
  const write = vi.fn(async () => {});
  const reload = service.restart();
  await Promise.all([
    expect(reload).rejects.toThrow('invalid build'),
    expect(service.run(write)).rejects.toThrow('invalid build'),
  ]);
  expect(await service.restart()).toBe(3);
  expect(close).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
});

it('连续重启期间退出不会启动额外进程', async () => {
  const { service, start, close } = fixture();
  await Promise.allSettled([service.restart(), service.restart(), service.close(), service.close()]);
  expect(start).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
  await expect(service.run(async worker => worker.id)).rejects.toThrow('退出');
});
