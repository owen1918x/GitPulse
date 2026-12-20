import type { WorkPreview, WorkProposalSet } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseWorkAnswer } from '@gitpulse/ai-provider/work';
import { Store } from '@gitpulse/database';
import { readWork } from '@gitpulse/database/work-items';
import { stats } from '@gitpulse/git-engine';
import { createReport } from '@gitpulse/report-engine';
import { readBoard } from '@gitpulse/report-engine/workday';
import { day, filterSchema, projectSchema } from '@gitpulse/shared';
import fastify from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { registerAI } from '../../apps/server/src/modules/ai/ai.route';
import { registerWork } from '../../apps/server/src/modules/notes/work.route';
import { registerErrors } from '../../apps/server/src/plugins/errors';

const date = day(Date.now(), 'UTC');
const filter = { from: date, to: date, people: ['me@example.test'], ids: [], team: '', group: '', tag: '' };
const service = {
  id: randomUUID(),
  name: '模拟模型',
  kind: 'API',
  model: 'local',
  url: 'https://example.invalid/v1',
  timeout: 10,
  limit: 1000,
  temperature: 0,
  effort: '',
};
let store: Store;
let app: FastifyInstance;
const get = vi.fn(async () => '');
const call = (path: string, payload: object) => app.inject({ method: 'POST', url: `/api/${path}`, payload });
const board = () => readBoard(store, filterSchema.parse(filter), stats).view;
const scope = () => ({ filter, version: board().version });
async function preview() {
  const res = await call('ai/work/preview', scope());
  expect(res.statusCode, res.body).toBe(200);
  return res.json<WorkPreview>();
}
function answer(groups: unknown) {
  return Response.json({ choices: [{ message: { content: JSON.stringify(groups) } }] });
}
const response = [
  { sources: [1, 2], title: '回调联调', reason: '两端都在核对回调签名' },
  { sources: [3], title: '整理接口说明', reason: '记录了文档调整' },
];
beforeEach(() => {
  store = new Store(mkdtempSync(join(tmpdir(), 'gp-work-ai-')));
  store.put('config', 'main', { ...store.config, zone: 'UTC', me: filter.people[0], providers: [service], provider: service.id });
  app = fastify({ logger: false });
  registerErrors(app);
  registerAI(app, store, { get, set: async () => {} });
  registerWork(app, store);
  for (const id of ['web', 'api', 'private']) {
    store.put('project', id, projectSchema.parse({
      id,
      name: id,
      path: id,
      branch: 'main',
      latest: '',
      common: '',
      remote: '',
      refs: [],
      ai: id !== 'private',
    }));
  }
  const note = (pid: string, time: string, text: string) => {
    const id = randomUUID();
    store.put('note', id, { id, pid, date, time, text, category: '其他' });
  };
  note('web', '12:00', '核对回调签名 token=hidden_value');
  note('api', '11:00', '排查回调验签');
  note('api', '10:00', '改文档');
  note('api', '09:00', '未选中资料');
  note('private', '08:00', '禁止分析');
  note('', '07:00', '独立记录');
  vi.stubGlobal('fetch', vi.fn(async () => answer(response)));
});
afterEach(async () => {
  await app.close();
  store.db.close();
  rmSync(store.dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  get.mockReset().mockResolvedValue('');
});
it('只发送明确选择的脱敏来源，采纳后跨项目可查，整批撤销', async () => {
  const before = scope();
  const p = await preview();
  expect(p.inputs).toHaveLength(4);
  expect(JSON.stringify(p)).not.toMatch(/hidden_value|禁止分析|独立记录/);
  expect(fetch).not.toHaveBeenCalled();
  const run = await call('ai/work/run', { ...before, token: p.token, selected: [1, 2, 3] });
  expect(run.statusCode, run.body).toBe(200);
  const result = run.json<WorkProposalSet>();
  expect(result.proposals).toEqual(response);
  expect(fetch).toHaveBeenCalledOnce();
  const body = String(vi.mocked(fetch).mock.calls[0][1]?.body);
  expect(body).toContain('排查回调验签');
  expect(body).not.toMatch(/hidden_value|禁止分析|独立记录|未选中资料|me@example/);
  expect(readWork(store, store.config).items).toHaveLength(0);
  const payload = { ...before, ...result, selected: [0, 1] };
  expect((await call('ai/work/apply', { ...payload, proposals: response.slice(1) })).statusCode).toBe(400);
  expect((await call('ai/work/apply', payload)).statusCode).toBe(200);
  expect(board().items.find(i => i.title === '回调联调')?.facts).toHaveLength(2);
  expect(board().items.some(i => i.title === '整理接口说明')).toBe(true);
  expect((await call('ai/work/apply', payload)).statusCode).toBe(400);
  const report = createReport(store, stats(store, filter), filter, '日报', '事项', '', stats);
  expect(report.body).toContain('回调联调');
  const partial = { ...filter, ids: ['web'] };
  expect(createReport(store, stats(store, partial), partial, '日报', '事项', '', stats).body).not.toContain('回调联调');
  expect((await call('work/change', { ...scope(), action: { type: 'undo' } })).statusCode).toBe(200);
  expect(board().items).toHaveLength(6);
  expect(report.body).toContain('回调联调');
  expect(store.aiCalls[0].purpose).toBe('事项整理');
});
it('拆出跨项目来源后不保留混合标题，收窄日报只含本项目事实', async () => {
  const p = await preview();
  const run = await call('ai/work/run', { ...scope(), token: p.token, selected: [1, 2, 3] });
  expect(run.statusCode).toBe(200);
  const applied = await call('ai/work/apply', { ...scope(), ...run.json(), selected: [0] });
  expect(applied.statusCode).toBe(200);
  const item = board().items.find(i => i.title === '回调联调')!;
  const key = item.facts.find(f => f.pid === 'api')!.key;
  const split = await call('work/change', { ...scope(), action: { type: 'split', id: item.id, key } });
  expect(split.statusCode).toBe(200);
  const partial = { ...filter, ids: ['web'] };
  const report = createReport(store, stats(store, partial), partial, '日报', '事项', '', stats);
  expect(report.body).not.toContain('回调联调');
  expect(report.body).not.toContain('排查回调验签');
  expect(board().items.some(i => i.title === '整理接口说明')).toBe(false);
});
it('不能把未复现或失败改成完成，不能替换限定词', () => {
  const fact = board().items[0].facts[0];
  const check = (text: string, title: string) => parseWorkAnswer(
    JSON.stringify([{ sources: [1], title, reason: '相关记录' }]),
    new Map([[1, { ...fact, text }]]),
    [],
  );
  expect(check('回调故障未复现，明天再试', '回调故障修复完成')).toEqual([]);
  expect(check('验签未成功', '验签成功')).toEqual([]);
  expect(check('支付尚未发布', '支付已发布')).toEqual([]);
  expect(check('计划明天上线支付功能', '支付功能已上线')).toEqual([]);
  expect(check('是否已完成联调', '已完成联调')).toEqual([]);
  expect(check('验签失败', '尝试验签成功')).toEqual([]);
  expect(check('回调未通过', '回调未通过')).toHaveLength(1);
});
it('加入第三条来源也不能绕过明确拒绝，其他改名仍可保留', () => {
  const facts = board().items.map(i => i.facts[0]);
  const pair = facts.filter(f => f.pid === 'api');
  const selected = new Map([pair[0], facts.find(f => f.pid === 'web')!, pair[1], pair[2]].map((f, i) => [i + 1, f]));
  const rename = { ...response[1], sources: [4] };
  const raw = JSON.stringify([{ ...response[0], sources: [3, 2, 1] }, rename]);
  expect(parseWorkAnswer(raw, selected, [])).toHaveLength(2);
  expect(parseWorkAnswer(raw, selected, [{ id: pair[0].key, other: pair[1].key, pid: 'api', accepted: false }])).toEqual([rename]);
});
it('返回建议后撤回项目授权，原建议不可采纳', async () => {
  const p = await preview();
  const run = await call('ai/work/run', { ...scope(), token: p.token, selected: [1, 2, 3] });
  expect(run.statusCode).toBe(200);
  store.put('project', 'api', { ...store.projects.find(i => i.id === 'api'), ai: false });
  expect((await call('ai/work/apply', { ...scope(), ...run.json(), selected: [0] })).statusCode).toBe(400);
  expect(readWork(store, store.config).items).toHaveLength(0);
  expect((await preview()).inputs.map(i => i.project)).toEqual(['web']);
});
it('读取密钥期间撤销授权，发送前中止', async () => {
  const p = await preview();
  get.mockImplementationOnce(async () => {
    store.put('project', 'api', { ...store.projects.find(i => i.id === 'api'), ai: false });
    return '';
  });
  expect((await call('ai/work/run', { ...scope(), token: p.token, selected: [1, 2] })).statusCode).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});
it('越界、重复编号和响应期间来源变化都不能写入', async () => {
  const p = await preview();
  const run = () => call('ai/work/run', { ...scope(), token: p.token, selected: [1, 2] });
  expect((await run()).statusCode).toBe(400);
  vi.mocked(fetch).mockResolvedValueOnce(answer([{ ...response[0], sources: [1, 1] }]));
  expect((await run()).statusCode).toBe(400);
  vi.mocked(fetch).mockImplementationOnce(async () => {
    store.remove('note', store.notes[0].id);
    return answer(response.slice(0, 1));
  });
  expect((await run()).statusCode).toBe(400);
  expect(readWork(store, store.config).items).toHaveLength(0);
});
