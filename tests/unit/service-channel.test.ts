import { expect, it } from 'vitest';
import { z } from 'zod';
import { business, channel, platform, taskFrame } from '../../apps/desktop/src/main/service-contract';

const echo: { echo: [z.ZodString, z.ZodString] } = { echo: [z.string(), z.string()] };
interface Echo { echo: [string, string] }
it('并行调用按编号响应，关闭时拒绝未完成请求', async () => {
  const sent: unknown[] = [];
  const client = channel<Echo, Echo>(echo, echo, msg => sent.push(msg), { echo: x => x });
  const slow = client.call('echo', 'first');
  const fast = client.call('echo', 'second');
  await client.receive({ id: 2, ok: true, output: 'two' });
  expect(await fast).toBe('two');
  client.close();
  await expect(slow).rejects.toThrow('后台操作失败');
  await expect(client.call('echo', 'late')).rejects.toThrow();
  expect(sent).toHaveLength(2);
});
it('隔离系统操作异常，不向请求方回传敏感上下文', async () => {
  const sent: unknown[] = [];
  const client = channel<Echo, Echo>(echo, echo, msg => sent.push(msg), {
    echo: () => {
      throw new Error('private test data');
    },
  });
  await client.receive({ id: 11, op: 'echo', input: 'test' });
  expect(sent).toEqual([{ id: 11, ok: false }]);
});

it('异常后台消息无法触发系统操作或传入任务列表', async () => {
  const sent: unknown[] = [];
  const client = channel(business, platform, msg => sent.push(msg), {
    directory: () => {},
    reveal: () => {},
    pick: () => '',
    isEnabled: () => true,
    startup: () => {},
    available: () => true,
    encrypt: () => new Uint8Array(),
    decrypt: () => 'private',
  });
  for (const [id, op, input] of [[1, 'decrypt', 400], [2, 'startup', 1], [3, 'pick', true], [4, 'constructor', '']]) {
    await client.receive({ id, op, input });
    expect(sent.at(-1)).toEqual({ id, ok: false });
  }
  await client.receive(null);
  expect(taskFrame.safeParse({ tasks: [{ id: 'abc', name: 'abc', paused: false, message: 123 }] }).success).toBe(false);
  expect(taskFrame.safeParse({ tasks: [] }).success).toBe(true);
  const pending = client.call('ready', undefined);
  await client.receive({ id: 1, ok: true, output: '123' });
  await expect(pending).rejects.toThrow('后台操作失败');
});
