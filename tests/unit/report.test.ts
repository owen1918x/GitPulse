import type { Filter, Report, Stats } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import type { Vault } from '../../apps/server/src/services/vault';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { createReport } from '@gitpulse/report-engine';
import { configSchema, includeWorkNotes, zero } from '@gitpulse/shared';
import Fastify from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { registerNotes } from '../../apps/server/src/modules/notes/notes.route';
import { registerReports } from '../../apps/server/src/modules/reports/reports.route';
import { exportFile } from '../../packages/report-engine/export';

let store: Store;
let app: FastifyInstance;
let vaultURL = '';
const filter: Filter = {
  from: '2026-12-14',
  to: '2026-12-14',
  ids: [],
  people: [],
  team: '',
  group: '',
  tag: '',
};
const stats: Stats = {
  rows: [],
  projects: {},
  daily: {},
  people: [],
  warnings: [],
  status: '完整',
  metrics: zero(),
};
function post(path: string, payload: Record<string, unknown>) {
  return app.inject({ method: 'POST', url: `/api/${path}`, payload });
}
it('已确认本人的工作记录按人员标识匹配，同名和团队范围须主动纳入', () => {
  const config = configSchema.parse({ me: 'Lin', meId: 'one' });
  const mine = { ...filter, people: ['id:one'] };
  expect(includeWorkNotes(mine, config, false)).toBe(true);
  expect(includeWorkNotes({ ...mine, people: ['Lin'] }, config, false)).toBe(false);
  expect(includeWorkNotes({ ...mine, team: 'web' }, config, false)).toBe(false);
  expect(includeWorkNotes({ ...mine, team: 'web', includeNotes: true }, config, false)).toBe(true);
});

it('同名项目在报告快照中按项目 ID 独立保留', () => {
  const projects = { a: { ...zero(), count: 2 }, b: { ...zero(), count: 1 } };
  for (const id of Object.keys(projects))
    store.put('project', id, { id, name: 'web', enabled: true });
  const report = createReport(store, { ...stats, projects }, filter, '日报', '数据');
  expect(report.projectSources).toEqual([
    { id: 'a', name: 'web', count: 2 },
    { id: 'b', name: 'web', count: 1 },
  ]);
});

async function generate() {
  return (await post('reports/generate', { filter, kind: '日报', mode: '提交' })).json<Report>();
}
beforeEach(() => {
  store = new Store(mkdtempSync(join(tmpdir(), 'gitpulse-report-')));
  app = Fastify();
  vaultURL = '';
  registerNotes(app, store);
  registerReports(
    app,
    store,
    {
      get: async () => vaultURL,
      set: async (_id: string, url: string) => {
        vaultURL = url;
      },
    } as unknown as Vault,
    async (f, k, m) => {
      const r = createReport(store, stats, f, k, m);
      store.put('report', r.id, r);
      return r;
    },
  );
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await app.close();
  store.db.close();
  rmSync(store.dir, { recursive: true, force: true });
});
it('汇总已确认日报并保留人工补充，按日期避免重复', async () => {
  const note = {
    id: '',
    text: '测试需求评审',
    category: '评审',
    pid: '',
    date: filter.from,
    time: '10:33',
  };
  expect((await post('notes/save', note)).statusCode).toBe(200);
  const first = await generate();
  expect(first.body).toContain(note.text);
  const updated = (
    await post('reports/edit', { id: first.id, body: first.body, manual: '额外说明' })
  ).json<Report>();
  expect(updated.version).toBe(2);
  await post('reports/state', { id: updated.id, state: '已确认' });
  await post('notes/save', { ...note, text: '技术调研', date: '2026-12-15' });
  const week = createReport(store, stats, { ...filter, to: '2026-12-20' }, '周报', '提交');
  expect(week.body.match(/测试需求评审/g)).toHaveLength(1);
  expect(week.body).toContain('额外说明');
  expect(week.body).toContain('技术调研');
  expect(week.body.match(/有效提交/g)).toHaveLength(1);
  expect(store.get<Report>('report', first.id)?.manual).toBe('');
  const regen = (
    await post('reports/generate', { filter, kind: '日报', mode: '提交', inherit: updated.id })
  ).json<Report>();
  expect(regen.manual).toBe('额外说明');
  expect(regen.version).toBe(3);
  store.put('config', 'main', { ...store.config, merges: !store.config.merges });
  const revised = createReport(store, stats, { ...filter, to: '2026-12-20' }, '周报', '提交');
  expect(revised.body).not.toContain('额外说明');
  expect(store.get<Report>('report', updated.id)?.manual).toBe('额外说明');
});
it('数据不可用时不显示零提交，可导出三种格式', async () => {
  const r = createReport(store, { ...stats, status: '不可用' }, filter, '日报', '数据');
  expect(r.body).not.toContain('0 次');
  expect((await exportFile(r, 'md')).buffer.toString()).toBe(r.body);
  for (const fmt of ['xlsx', 'docx'])
    expect((await exportFile(r, fmt)).buffer.subarray(0, 2).toString()).toBe('PK');
});
it('发送必须逐次审核，目标变动令审核失效，重复提交只发送一次', async () => {
  const fetch = vi.fn(async () => new Response('ok'));
  vi.stubGlobal('fetch', fetch);
  const slack = {
    enabled: true,
    target: '#test',
    url: 'https://hooks.slack.com/services/test/example/fake',
  };
  expect(
    (await post('reports/slack', { ...slack, url: 'https://invalid.example/' })).statusCode,
  ).toBeGreaterThanOrEqual(400);
  await post('reports/slack', slack);
  const { id } = await generate();
  await post('reports/state', { id, state: '已确认' });
  expect(fetch).not.toHaveBeenCalled();
  const review = async () => (await post('reports/review', { id })).json<{ token: string }>().token;
  const stale = await review();
  await post('reports/slack', { ...slack, target: '#new' });
  await post('reports/send', { id, token: stale });
  expect(fetch).not.toHaveBeenCalled();
  const staleContent = await review();
  await post('reports/edit', { id, body: '新正文', manual: '' });
  await post('reports/send', { id, token: staleContent });
  expect(fetch).not.toHaveBeenCalled();
  const a = await review();
  const b = await review();
  await Promise.all([a, b, a].map(token => post('reports/send', { id, token })));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(store.get<Report>('report', id)?.delivery).toBe('已发送');
  expect(JSON.stringify(store.reports)).not.toContain(slack.url);
});

it('多行工作记录在报告中缩进续行', () => {
  store.put('note', 'n1', { id: 'n1', date: '2026-12-14', time: '10:30', category: '开发', pid: '', text: '完成编辑器集成\n- 支持实时预览\n- 支持 @ 选项目' });
  const report = createReport(store, stats, filter, '日报', '提交');
  expect(report.body).toContain('- 10:30 · 开发 · 完成编辑器集成\n  - 支持实时预览\n  - 支持 @ 选项目');
});
