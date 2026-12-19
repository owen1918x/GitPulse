import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { needsAttention } from '@gitpulse/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildApplication } from '../../apps/server/src/app';
import { Jobs } from '../../apps/server/src/modules/tasks/jobs';
import { Vault } from '../../apps/server/src/services/vault';

let dir: string;
let store: Store;
it.each([true, false])('人工核实收到状态 %s 只影响对应版本，未收到须重新审核', async (received) => {
  const id = randomUUID();
  const other = randomUUID();
  store.put('config', 'main', { ...store.config, slack: true, target: '#test' });
  store.put('report', id, { id, delivery: '结果待核实', body: '测试', version: 1 });
  store.put('sent', 'first', id);
  store.put('sent', 'second', other);
  vi.spyOn(Vault.prototype, 'get').mockResolvedValue('https://hooks.slack.com/services/a/b/c');
  const { app } = await buildApplication(store, 47839, join(dir, 'web'));
  const headers = { 'host': '127.0.0.1:47839', 'x-gitpulse': '1' };
  const post = (op: string, payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: `/api/reports/${op}`, headers, payload: { id, ...payload } });
  try {
    expect((await post('reconcile', { received: 'false' })).statusCode).toBe(400);
    expect((await post('reconcile', { received })).statusCode).toBe(200);
    expect((await post('reconcile', { received: !received })).statusCode).toBe(400);
    expect(store.reports[0].delivery).toBe(received ? '已发送' : '待审核');
    expect(store.get('sent', 'first')).toBe(received ? id : undefined);
    expect(store.get('sent', 'second')).toBe(other);
    expect((await post('send', { token: randomUUID() })).statusCode).toBe(400);
    expect((await post('review', {})).statusCode).toBe(received ? 400 : 200);
    expect(fetch).not.toHaveBeenCalled();
  }
  finally {
    await app.close();
  }
});
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gitpulse-recovery-'));
  vi.stubEnv('GITPULSE_HOME', dir);
  vi.stubGlobal('fetch', vi.fn());
  store = new Store(dir);
});
afterEach(() => {
  if (store.db.isOpen)
    store.db.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

it('重启只标记已中断任务，正常结束及失败均清除活动记录', async () => {
  const jobs = new Jobs(store, new Vault(dir));
  await jobs.job('同步 A', async () => {
    const [active] = store.all<{ id: string }>('activeTask');
    expect(active.id).toEqual([...jobs.tasks.keys()][0]);
    const second = new Store(dir);
    try {
      expect(second.all('activeTask')).toHaveLength(1);
      expect(second.logs).toHaveLength(0);
    }
    finally {
      second.db.close();
    }
  });
  await expect(jobs.job('同步 B', async () => {
    throw new Error('失败');
  })).rejects.toThrow('失败');
  expect(store.all('activeTask')).toHaveLength(0);
  store.put('activeTask', 'lost', { id: 'lost', name: '生成日报', pid: 2147483647 });
  for (let i = 0; i < 2; i++) {
    store.db.close();
    store = new Store(dir);
    expect(store.all('activeTask')).toHaveLength(0);
    expect(store.logs.filter(log => log.message.includes('中断'))).toEqual([
      expect.objectContaining({ type: '失败', message: expect.stringContaining('生成日报') }),
    ]);
  }
});

it('未确认的 Slack 发送保留去重记录，重启及恢复备份后均不重发', async () => {
  const id = randomUUID();
  store.put('config', 'main', { ...store.config, slack: true, target: '#test' });
  store.put('report', id, { id, delivery: '发送中', details: ['保留明细'] });
  store.put('sent', 'fingerprint', id);
  const name = store.backup();
  store.db.close();
  store = new Store(dir);
  vi.spyOn(Vault.prototype, 'get').mockResolvedValue('https://hooks.slack.com/services/a/b/c');
  const { app } = await buildApplication(store, 47839, join(dir, 'web'));
  const headers = { 'host': '127.0.0.1:47839', 'x-gitpulse': '1' };
  try {
    expect(store.reports[0].delivery).toBe('结果待核实');
    const review = await app.inject({
      method: 'POST',
      url: '/api/reports/review',
      headers,
      payload: { id },
    });
    expect(review.statusCode).toBe(400);
    expect(review.json().message).toContain('核对 Slack 频道');
    const restore = await app.inject({
      method: 'POST',
      url: '/api/maintenance',
      headers,
      payload: { action: 'restore', name },
    });
    expect(restore.statusCode).toBe(200);
    expect(store.get('report', id)).toEqual({ id, delivery: '结果待核实', details: ['保留明细'] });
    expect(store.get('sent', 'fingerprint')).toBe(id);
    expect(store.logs.filter(log => log.type === 'Slack')).toHaveLength(1);
    expect(store.logs.filter(needsAttention)).toContainEqual(expect.objectContaining({ type: 'Slack' }));
    expect(fetch).not.toHaveBeenCalled();
  }
  finally {
    await app.close();
  }
});
