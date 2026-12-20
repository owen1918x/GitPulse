import type { Filter, Report, Stats } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import type { Vault } from '../../apps/server/src/services/vault';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { readWork } from '@gitpulse/database/work-items';
import { stats as readStats } from '@gitpulse/git-engine';
import { createReport } from '@gitpulse/report-engine';
import { dailyUpdate } from '@gitpulse/report-engine/daily';
import { conciseProgress, configSchema, includeWorkNotes, progressExcerpt, projectSchema, zero } from '@gitpulse/shared';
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
it('同一事项的工作记录保留分类、时序和限定语，初次结果不作整组标题', async () => {
  const base = createReport(store, readStats(store, filter), filter, '日报', '事项');
  store.put('report', base.id, base);
  const inputs = [
    ['09:00', '评审', '【支付回调】验签未通过'],
    ['10:15', '会议', '支付回调：确认复查范围\n- 仍待实测'],
    ['11:20', '问题排查', '支付回调：复核通过'],
  ];
  const refs = inputs.map(([time, category, text]) => {
    const id = randomUUID();
    store.put('note', id, { id, date: filter.from, time, category, text, pid: '' });
    return { key: `n:${id}`, date: filter.from, pid: '' };
  });
  const book = readWork(store, store.config);
  const item = { id: randomUUID(), titleSource: refs[0].key, title: '', refs, pinned: 0, finished: 0, plan: '' };
  const save = () => store.put('personal-work', book.owner, { ...book, items: [item] });
  save();
  const render = () => createReport(store, readStats(store, filter), filter, '日报', '事项', '', readStats);
  const initial = render();
  expect(initial.body).toContain('## 支付回调\n\n- 09:00 · 评审 · 【支付回调】验签未通过');
  expect(initial.body.match(/验签未通过/g)).toHaveLength(1);
  expect(initial.body).toContain('- 10:15 · 会议 · 支付回调：确认复查范围\n  - 仍待实测\n- 11:20 · 问题排查 · 支付回调：复核通过');
  expect(initial.refs).toHaveLength(3);
  item.title = '收银台联调';
  save();
  expect(render().body).toContain('## 收银台联调');
  const preview = (await post('reports/daily-preview', { id: base.id })).json();
  expect(preview.notes).toBe(3);
  expect(preview.text.match(/收银台联调/g)).toHaveLength(1);
  expect(preview.text).toContain('- 收银台联调\n  - 09:00 · 评审 · 【支付回调】验签未通过');
  expect(preview.text).toContain('\n    - 仍待实测\n  - 11:20 · 问题排查 · 支付回调：复核通过');
  const next = (await post('reports/daily-append', { id: base.id, token: preview.token, text: preview.text })).json<Report>();
  expect(next.body).toContain(preview.text);
  expect(next.refs).toHaveLength(3);
  expect(store.get<Report>('report', base.id)?.body).toBe(base.body);
});
it.each(['验证支付回调未成功，', '【支付回调已完成】'])('不把 %s 当作记录组标题，分类不能遮盖人工名称', (prefix) => {
  const base = createReport(store, stats, filter, '日报', '事项');
  store.put('report', base.id, base);
  const book = readWork(store, store.config);
  const refs = ['一', '二'].map((suffix) => {
    const id = randomUUID();
    store.put('note', id, { id, date: filter.from, time: '10:00', text: `${prefix}渠道${suffix}`, category: '问题排查', pid: '' });
    return { key: `n:${id}`, date: filter.from, pid: '' };
  });
  const item = { id: randomUUID(), titleSource: refs[0].key, title: '', refs, pinned: 0, finished: 0, plan: '' };
  store.put('personal-work', book.owner, { ...book, items: [item] });
  const rendered = createReport(store, stats, filter, '日报', '事项');
  expect(rendered.body).toContain('## 工作进展');
  expect(rendered.body).not.toContain('## 支付回调未');
  expect(rendered.body.split(prefix)).toHaveLength(3);
  expect(rendered.body).not.toContain('## 支付回调已完成');
  store.put('personal-work', book.owner, { ...book, items: [{ ...item, title: '排查', refs: refs.slice(0, 1) }] });
  const preview = dailyUpdate(store, base, () => stats);
  expect(preview.text).toContain(`- 排查 · 10:00 · 问题排查 · ${prefix}`);
});

it('跨项目同名记录不合写新增段落，缩小范围不带入混合名称或其他记录', () => {
  store.put('config', 'main', { ...store.config, me: 'Lin' });
  const mine = { ...filter, people: ['Lin'] };
  const ids = ['web', 'api'];
  for (const id of ids)
    store.put('project', id, { id, name: '商城', enabled: true });
  const base = createReport(store, stats, mine, '日报', '事项');
  store.put('report', base.id, base);
  const refs = ids.map((pid) => {
    const id = randomUUID();
    store.put('note', id, { id, date: filter.from, time: '13:30', text: `【支付回调】${pid} 验收`, category: '协作', pid });
    return { key: `n:${id}`, date: filter.from, pid };
  });
  const book = readWork(store, store.config);
  const item = { id: randomUUID(), title: '联合验收', refs, pinned: 0, finished: 0, plan: '' };
  store.put('personal-work', book.owner, { ...book, items: [item] });
  const preview = dailyUpdate(store, base, () => stats);
  expect(preview.text.match(/商城 · 联合验收 · 13:30 · 协作/g)).toHaveLength(2);
  const partial = createReport(store, stats, { ...mine, ids: ['web'] }, '日报', '事项', '', () => stats);
  expect(partial.body).toContain('web 验收');
  expect(partial.body).not.toContain('api 验收');
  expect(partial.body).not.toContain('联合验收');
  expect(partial.refs).toHaveLength(1);
});
it('分类不重复前置，不从正文猜测，普通记录和手写标签不改写', () => {
  for (const [category, text] of [['评审', '评审退款流程'], ['开发', '排查签名'], ['其他', '会议纪要'], ['协作', '协作：接口对齐'], ['文档', '补充说明'], ['接口评审', '核对字段'], ['UI/UX 评审', '核对布局'], ['评审\n## 标题', '核对参数']]) {
    const id = randomUUID();
    store.put('note', id, { id, date: filter.from, time: '12:00', category, text, pid: '' });
  }
  const result = createReport(store, readStats(store, filter), filter, '日报', '事项');
  expect(result.body).toContain('12:00 · 评审退款流程');
  expect(result.body).toContain('12:00 · 排查签名');
  expect(result.body).toContain('12:00 · 会议纪要');
  expect(result.body).toContain('12:00 · 协作：接口对齐');
  expect(result.body).toContain('12:00 · 文档 · 补充说明');
  expect(result.body).toContain('12:00 · 接口评审 · 核对字段');
  expect(result.body).toContain('12:00 · 核对参数');
  expect(result.body).not.toContain('## 标题');
  expect(result.body).toContain('12:00 · UI/UX 评审 · 核对布局');
  expect(result.refs).toHaveLength(8);
});
it('未启用项目的事项日报仅说明一次未知统计，保留记录与快照状态', () => {
  store.put('note', 'one', { id: 'one', date: filter.from, time: '11:00', text: '复核支付结果', category: '其他', pid: '' });
  const data = { ...stats, status: '不可用' as const };
  const report = createReport(store, data, filter, '日报', '事项');
  expect(report.status).toBe('不可用');
  expect(report.body.match(/^> /gm)).toHaveLength(1);
  expect(report.body).toContain('未启用代码项目，代码统计不可用，提交数量未知');
  expect(report.body).toContain('复核支付结果');
  expect(report.body).not.toContain('0 次');
  expect(report.dailyBase?.header).toContain('提交数量未知');
  expect(createReport(store, data, filter, '日报', '数据').body).toContain('本地完整性提示');
  store.put('config', 'main', { ...store.config, me: 'Lin' });
  store.put('project', 'a', { id: 'a', name: 'web', enabled: true });
  const unavailable = createReport(store, data, { ...filter, people: ['Lin'] }, '日报', '事项');
  expect(unavailable.body).toContain('本地完整性提示');
  expect(unavailable.body).not.toContain('未启用代码项目');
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

it('晚到进展只补一次，旧来源变化或旧预览不能覆盖，周报复用确认后的改写', async () => {
  const first = createReport(store, readStats(store, filter), filter, '日报', '提交');
  store.put('report', first.id, first);
  const body = `${first.body.replace(/^# .*/, '# 人工标题')}\n\n> 人工保留的风险`;
  const base = (await post('reports/edit', { id: first.id, body, manual: '继续复核' })).json<Report>();
  const id = base.id;
  await post('reports/state', { id, state: '已确认' });
  const note = { id: '', text: '新增评审', category: '评审', pid: '', date: filter.from, time: '18:00' };
  await post('notes/save', note);
  const preview = async () => (await post('reports/daily-preview', { id })).json();
  const old = await preview();
  expect(old).toMatchObject({ status: 'append', notes: 1, commits: 0 });
  await post('notes/save', { ...note, text: '复查通过' });
  const append = (token: string) => post('reports/daily-append', { id, token, text: '评审复查通过' });
  expect((await append(old.token)).statusCode).toBeGreaterThanOrEqual(400);
  const fresh = await preview();
  expect(fresh.notes).toBe(2);
  const next = (await append(fresh.token)).json<Report>();
  expect(next).toMatchObject({ state: '草稿', manual: '继续复核', version: 3 });
  expect(next.body.startsWith(body)).toBe(true);
  expect(store.get<Report>('report', id)?.state).toBe('已确认');
  expect((await append(fresh.token)).statusCode).toBeGreaterThanOrEqual(400);
  expect(store.reports).toHaveLength(3);
  const check = async () => (await post('reports/daily-preview', { id: next.id })).json().status;
  expect(await check()).toBe('unchanged');
  await post('reports/state', { id: next.id, state: '已确认' });
  const week = createReport(store, stats, filter, '周报', '提交');
  for (const phrase of ['人工标题', '人工保留的风险', '继续复核', '评审复查通过'])
    expect(week.body.split(phrase)).toHaveLength(2);
  expect(week.body).not.toContain('新增评审');
  await post('notes/save', { ...note, id: store.notes[0].id, text: '已更正' });
  expect(await check()).toBe('review');
});

it('新提交更新统计与来源，保护手改统计区和旧版本', async () => {
  store.put('config', 'main', { ...store.config, zone: 'UTC', me: 'a@a.com' });
  const mine = { ...filter, people: ['a@a.com'] };
  const project = projectSchema.parse({
    id: 'a',
    name: '支付',
    path: 'a',
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: ['main'],
    signature: 'test',
  });
  function sync(count: number) {
    const rows = Array.from({ length: count }, (_, i) => ({
      pid: 'a',
      hash: String(i + 1).repeat(40),
      subject: i ? '修复验签异常' : '新增支付接口',
      source: 'a',
      date: filter.from,
      ts: Date.parse(filter.from) / 1000 + 60 * (i + 1),
      files: [{ path: 'pay.ts', add: 1, del: 0, binary: false }],
      reason: '',
      add: 1,
      del: 0,
      merge: false,
      person: 'me',
      author: 'me',
      email: 'a@a.com',
      team: '',
      patch: '',
      duplicate: '',
    }));
    store.saveBatch('a', rows);
    store.activate('a', new Set(rows.map(r => r.hash)), project);
  }
  sync(1);
  const base = createReport(store, readStats(store, mine), mine, '日报', '事项', '', readStats);
  store.put('report', base.id, base);
  expect(base.metrics.count).toBe(1);
  sync(3);
  const preview = async (id: string) => (await post('reports/daily-preview', { id })).json();
  const fresh = await preview(base.id);
  expect(fresh).toMatchObject({ status: 'append', commits: 2 });
  expect(fresh.text).not.toContain('新增支付接口');
  expect(fresh.text.split('修复验签异常')).toHaveLength(2);
  const next = (await post('reports/daily-append', { id: base.id, token: fresh.token, text: fresh.text })).json<Report>();
  expect(next.metrics.count).toBe(3);
  expect(next.refs).toHaveLength(3);
  const summary = store.reportSummaries().find(r => r.id === next.id)!;
  expect(summary.body).toContain('（2 次提交）');
  expect(conciseProgress(summary)).toContain('修复验签异常');
  expect(conciseProgress(summary)).not.toContain('（2 次提交）');
  const manual = '功能（app） · 人工保留（2 次提交）';
  const saved = (await post('reports/edit', { id: next.id, body: next.body, manual })).json<Report>();
  const withManual = store.reportSummaries().find(r => r.id === saved.id)!;
  expect(conciseProgress(withManual)).toContain(manual);
  expect(conciseProgress(withManual, `${next.body}编辑`)).toBeUndefined();
  expect(conciseProgress({ ...withManual, progressOmissions: [[0, '功能 · ']] })).toBeUndefined();
  expect(next.body).toContain('有效提交 3 次');
  expect(next.body).not.toContain('有效提交 1 次');
  expect((await preview(saved.id)).status).toBe('unchanged');
  const edited = (await post('reports/edit', { id: next.id, body: '人工统计', manual: '' })).json<Report>();
  expect(store.reportSummaries().find(r => r.id === edited.id)?.progressOmissions).toBeUndefined();
  sync(4);
  expect((await preview(edited.id)).status).toBe('review');
  expect((await preview(base.id)).status).toBe('unsupported');
});

it('日报摘录只省去快照原始统计头，保留编辑、补充和手动输入，不改报告', async () => {
  const base = await generate();
  const summary = () => store.reportSummaries()[0];
  const first = summary();
  expect(first).not.toHaveProperty('dailyBase');
  expect(progressExcerpt(first)).toBe('');
  const text = '## 代码统计\n\n> **待验收**\n\n- 😀 订单退款\n\n## 补充进展 · V2\n\n- 已补充校验';
  const manual = '  明日复核 [工单](https://example.test)';
  const body = `${first.body}\n\n${text}`;
  expect(progressExcerpt(first, body, manual)).toBe(`${text}\n\n${manual}`);
  expect(progressExcerpt(first, first.body, manual)).toBe(manual);
  expect(progressExcerpt(first, `${first.body}人工添加`, manual)).toBeUndefined();
  expect(progressExcerpt(first, body.replace('有效提交', '改过统计'))).toBeUndefined();
  expect(progressExcerpt({ ...first, kind: '周报' })).toBeUndefined();
  expect(progressExcerpt({ ...first, progressStart: undefined })).toBeUndefined();
  expect(store.reports).toHaveLength(1);
  await post('reports/edit', { id: base.id, body, manual });
  expect(progressExcerpt(summary())).toBe(`${text}\n\n${manual}`);
  await post('reports/edit', { id: base.id, body: '人工替换全部正文', manual });
  expect(summary().progressStart).toBeUndefined();
  const dataOnly = createReport(store, stats, filter, '日报', '数据');
  store.put('report', dataOnly.id, dataOnly);
  expect(summary().progressStart).toBeUndefined();
});
