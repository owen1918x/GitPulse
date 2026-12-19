import type { Config, Filter } from '@gitpulse/shared';
import type { Vault } from '../../apps/server/src/services/vault';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { summarize } from '@gitpulse/ai-provider';
import { Store } from '@gitpulse/database';
import { sync } from '@gitpulse/git-engine';
import { createReport } from '@gitpulse/report-engine';
import { projectSchema } from '@gitpulse/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Jobs } from '../../apps/server/src/modules/tasks/jobs';

vi.mock('@gitpulse/git-engine', async orig => ({
  ...(await orig<typeof import('@gitpulse/git-engine')>()),
  sync: vi.fn(),
}));
vi.mock('@gitpulse/ai-provider', () => ({ summarize: vi.fn() }));
let store: Store;
let jobs: Jobs;
const configure = (patch: Partial<Config>) => store.put('config', 'main', { ...store.config, ...patch });
const clock = (stamp: string) => vi.setSystemTime(new Date(`${stamp}Z`));
function project(id: string) {
  return store.put(
    'project',
    id,
    projectSchema.parse({
      id,
      name: id,
      path: 'dummy',
      branch: '',
      latest: '',
      remote: '',
      common: '',
      refs: [],
      signature: 'ready',
    }),
  );
}
function note(date: string) {
  return store.put('note', date, {
    id: date,
    text: `评审 ${date}`,
    date,
    time: '15:30',
    category: '评审',
    pid: '',
  });
}
const filter: Filter = {
  from: '2026-12-14',
  to: '2026-12-14',
  people: [],
  team: '',
  tag: '',
  group: '',
  ids: [],
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  clock('2026-12-14T08:00');
  store = new Store(mkdtempSync(join(tmpdir(), 'gitpulse-jobs-')));
  jobs = new Jobs(store, {} as Vault);
  configure({ zone: 'UTC', time: '18:30', auto: true, meId: 'me@test', me: '本人' });
  store.db.exec('insert into commits values (\'one\',\'old\',1,\'本人\',\'me@test\',\'旧提交\',0,\'[]\',\'\',1)');
  vi.mocked(sync).mockReset().mockResolvedValue();
  vi.mocked(summarize).mockReset().mockResolvedValue('模型摘要');
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('禁止联网');
    }),
  );
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  store.db.close();
  rmSync(store.dir, { recursive: true, force: true });
});
it('更新等待所有交互写入，交接后拒绝新请求并跳过定时调度', async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const writing = jobs.runInteractive(async () => {
    await pending;
    note('2026-12-14');
  });
  await expect(jobs.runInteractive(async () => {
    throw new Error('请求失败');
  })).rejects.toThrow('请求失败');
  expect(jobs.prepareUpdate()).toBe(false);
  finish();
  await writing;
  expect(jobs.prepareUpdate()).toBe(true);
  expect(jobs.prepareUpdate()).toBe(false);
  const late = vi.fn(async () => {});
  await expect(jobs.runInteractive(late)).rejects.toThrow('正在安装更新');
  expect(late).not.toHaveBeenCalled();
  configure({ autoBackup: true });
  const backup = vi.spyOn(store, 'backup');
  await jobs.tick();
  expect(backup).not.toHaveBeenCalled();
});
it('定时调度和独立后台同步阻止更新，忙时拒绝交接仍可继续工作', async () => {
  configure({ autoBackup: true, syncEvery: 0 });
  const tick = jobs.tick();
  expect(jobs.prepareUpdate()).toBe(false);
  await tick;
  project('one');
  const syncing = jobs.synchronize();
  expect(jobs.prepareUpdate()).toBe(false);
  await syncing;
  await expect(jobs.runInteractive(async () => 1)).resolves.toBe(1);
  expect(jobs.prepareUpdate()).toBe(true);
});
it('首日不补昨日，错过时间只补最近一期，关闭后不执行，重启后不重复', async () => {
  configure({ empty: '草稿', slack: true });
  jobs.enableDaily(store.config);
  await jobs.tick();
  expect(store.reports).toHaveLength(0);
  clock('2026-12-18T12:00');
  await Promise.all([jobs.tick(), jobs.tick()]);
  const [r] = store.reports;
  expect(r.filter.from).toBe('2026-12-17');
  expect(r.delivery).toBe('待审核');
  expect(r.status).toBe('不可用');
  expect(r.body).not.toContain('有效提交 0');
  jobs = new Jobs(store, {} as Vault);
  await jobs.tick();
  expect(store.reports).toHaveLength(1);
  configure({ auto: false });
  clock('2026-12-18T20:00');
  await jobs.tick();
  expect(store.reports).toHaveLength(1);
  configure({ auto: true });
  jobs.enableDaily(store.config);
  await jobs.tick();
  expect(store.reports).toHaveLength(2);
  jobs.enableDaily(store.config);
  await jobs.tick();
  expect(store.reports).toHaveLength(2);
});
it('跨夏令时按日历补最近一次，不以 24 小时回退', async () => {
  configure({ zone: 'America/New_York', empty: '草稿' });
  clock('2026-03-07T17:00');
  await jobs.tick();
  clock('2026-03-09T04:15');
  await jobs.tick();
  expect(store.reports[0].filter.from).toBe('2026-03-08');
});
it('默认无项目不生成虚假零数据，无提交跳过，记录模式保留手工工作', async () => {
  clock('2026-12-14T20:00');
  await jobs.tick();
  expect(store.logs.some(x => x.type === '数据异常')).toBe(true);
  project('one');
  clock('2026-12-15T20:00');
  await jobs.tick();
  expect(store.logs.some(x => x.type === '跳过')).toBe(true);
  expect(store.reports).toHaveLength(0);
  note('2026-12-16');
  configure({ empty: '工作记录', me: '本人' });
  clock('2026-12-16T20:00');
  await jobs.tick();
  expect(store.reports[0].body).toContain('评审 2026-12-16');
});
it('同步时限流并共享请求，重建请求等待已有任务，取消排队项目不执行', async () => {
  project('a');
  project('b');
  project('c');
  configure({ syncLimit: 1 });
  let resolve!: () => void;
  const blocked = new Promise<void>((done) => {
    resolve = done;
  });
  vi.mocked(sync).mockImplementationOnce(() => blocked);
  const first = jobs.synchronize(['a']);
  const more = jobs.synchronize(['a', 'b', 'c']);
  const rebuild = jobs.synchronize(['a'], true);
  await Promise.resolve();
  expect(sync).toHaveBeenCalledTimes(1);
  const waiting = [...jobs.tasks.values()].find(t => t.name === '同步 b')!;
  jobs.abort.get(waiting.id)?.abort();
  resolve();
  await Promise.all([first, more, rebuild]);
  expect(sync).toHaveBeenCalledTimes(3);
  expect(vi.mocked(sync).mock.calls.some(([, p, , rebuild]) => p.id === 'a' && rebuild)).toBe(true);
  expect(vi.mocked(sync).mock.calls.some(([, p]) => p.id === 'b')).toBe(false);
  expect(jobs.tasks.size).toBe(0);
});
it('每期只重试一次且不因备份失败阻断其他任务', async () => {
  project('one');
  configure({ autoBackup: true, syncEvery: 30 });
  clock('2026-12-14T20:00');
  const backup = vi.spyOn(store, 'backup').mockImplementation(() => {
    throw new Error('磁盘不可用');
  });
  const fail = vi.spyOn(jobs, 'generate').mockRejectedValue(new Error('生成失败'));
  for (let i = 0; i < 5; i++) await jobs.tick();
  expect(backup).toHaveBeenCalledTimes(2);
  expect(fail).toHaveBeenCalledTimes(2);
  expect(store.logs.some(l => l.message.includes('重试次数已用尽'))).toBe(true);
});
it('取消生成不重试，不中断其他调用共享的同步', async () => {
  project('one');
  configure({ empty: '草稿' });
  clock('2026-12-14T20:00');
  let resolve!: () => void;
  const blocked = new Promise<void>((done) => {
    resolve = done;
  });
  vi.mocked(sync).mockImplementationOnce(() => blocked);
  const generation = jobs.tick();
  await Promise.resolve();
  const task = [...jobs.tasks.values()].find(t => t.name === '生成日报')!;
  jobs.abort.get(task.id)?.abort();
  await generation;
  resolve();
  await jobs.synchronize();
  await jobs.tick();
  expect(store.reports).toHaveLength(0);
  expect(store.logs.some(l => l.type === '取消')).toBe(true);
});
it('周报保留已确认日报，仅对未覆盖的记录调用 AI', async () => {
  note('2026-12-14');
  note('2026-12-15');
  configure({ meId: '', me: '' });
  const { stats } = await import('@gitpulse/git-engine');
  const r = createReport(store, stats(store, filter), filter, '日报', '提交');
  store.put('report', r.id, { ...r, state: '已确认', manual: '额外事项' });
  const week = await jobs.generate({ ...filter, to: '2026-12-20' }, '周报', 'AI');
  expect(week?.body).toContain('额外事项');
  expect(week?.body).toContain('模型摘要');
  expect(vi.mocked(summarize).mock.calls[0][4].map(n => n.date)).toEqual(['2026-12-15']);
});

it('生成报告只同步统计范围内的项目、其副本和上游，全部项目时同步全部', async () => {
  configure({ meId: '', me: '' });
  for (const id of ['base', 'fork', 'fork-copy', 'other'])
    project(id);
  store.put('project', 'fork', { ...store.get<object>('project', 'fork'), upstream: 'base' });
  store.put('project', 'fork-copy', { ...store.get<object>('project', 'fork-copy'), link: 'fork' });
  const synced = () => vi.mocked(sync).mock.calls.map(([, p]) => p.id).sort();
  project('root');
  store.put('project', 'base', { ...store.get<object>('project', 'base'), upstream: 'root' });
  const steps: string[] = [];
  jobs.listeners.add(() => steps.push(...[...jobs.tasks.values()].map(t => `${t.name} | ${t.message}`)));
  await jobs.generate({ ...filter, ids: ['fork'] }, '日报', '提交');
  expect(synced()).toEqual(['base', 'fork', 'fork-copy']);
  expect(steps).toContain('生成日报 · fork | 同步统计范围 · fork，及上游 base');
  vi.mocked(sync).mockClear();
  store.put('project', 'base', { ...store.get<object>('project', 'base'), enabled: false });
  await jobs.generate({ ...filter, ids: ['fork'] }, '日报', '提交');
  expect(synced()).toEqual(['fork', 'fork-copy']);
  vi.mocked(sync).mockClear();
  await jobs.generate({ ...filter, ids: ['missing'] }, '日报', '提交');
  expect(synced()).toEqual([]);
  await jobs.generate(filter, '日报', '提交');
  expect(synced()).toEqual(['fork', 'fork-copy', 'other', 'root']);
  vi.mocked(sync).mockClear();
  await jobs.synchronize(['fork']);
  expect(synced()).toEqual(['fork', 'fork-copy']);
  vi.mocked(sync).mockClear();
  await jobs.synchronize(['fork'], true);
  expect(synced()).toEqual(['fork']);
});

it('计划人员因配置失效时不先同步直接暂停，仅因缺少提交时仍先同步', async () => {
  project('p');
  const plan = (id: string, people: string[]) => ({ name: id, id, enabled: true, weekdays: true, template: store.config.template, time: '18:30', ids: [], people, group: '', tag: '', team: '', ai: false, issue: '' });
  configure({
    auto: false,
    ignored: ['ghost'],
    collections: [{ id: 'g', name: '空集合', members: ['ghost'] }],
    plans: [plan('df70dbbf-3e07-4cac-a035-41092910311a', ['id:ghost']), plan('df70dbbf-3e07-4cac-a035-41092910311b', ['scope:collection:g'])],
  });
  clock('2026-12-14T19:00');
  await jobs.tick();
  expect(sync).not.toHaveBeenCalled();
  expect(store.config.plans.map(p => [p.enabled, p.issue])).toEqual([[false, '人员、项目或模板已失效，请重新选择'], [false, '人员、项目或模板已失效，请重新选择']]);

  configure({ plans: [plan('df70dbbf-3e07-4cac-a035-41092910311c', ['id:newcomer'])] });
  await jobs.tick();
  expect(vi.mocked(sync).mock.calls.map(([, p]) => p.id)).toEqual(['p']);
  expect(store.config.plans[0].enabled).toBe(false);
});

it('同一轮运行了只含部分项目的计划时，定时同步仍同步其余项目', async () => {
  project('p');
  project('q');
  const plan = { name: '甲', id: 'df70dbbf-3e07-4cac-a035-410929103119', enabled: true, weekdays: true, template: store.config.template, time: '18:30', ids: ['p'], people: [], group: '', tag: '', team: '', ai: false, issue: '' };
  configure({ auto: false, plans: [plan], empty: '草稿', syncEvery: 30 });
  clock('2026-12-14T19:00');
  await jobs.tick();
  expect(store.reports.map(r => r.title)).toEqual(['甲 · 2026-12-14']);
  expect(vi.mocked(sync).mock.calls.map(([, p]) => p.id).sort()).toEqual(['p', 'q']);
});

it('多个计划独立触发，超范围只生成本地报告，移除项目后暂停', async () => {
  project('p');
  const plans = ['甲', '乙'].map((name, i) => ({ name, id: `df70dbbf-3e07-4cac-a035-41092910311${i}`, enabled: true, weekdays: true, template: store.config.template, time: '18:30', ids: ['p'], people: [], group: '', tag: '', team: '', ai: !i, issue: '' }));
  configure({ auto: false, plans, empty: '草稿' });
  clock('2026-12-14T19:00');
  await jobs.tick();
  await jobs.tick();
  expect(store.reports.map(r => r.title)).toEqual(['乙 · 2026-12-14', '甲 · 2026-12-14']);
  expect(summarize).not.toHaveBeenCalled();
  expect(store.config.plans[0].issue).toContain('授权');
  store.remove('project', 'p');
  clock('2026-12-15T19:00');
  await jobs.tick();
  expect(store.config.plans.every(p => !p.enabled)).toBe(true);
  expect(store.reports).toHaveLength(2);
});

it('未标记本人时团队日报不自动带入私人记录', async () => {
  project('a');
  note('2026-12-14');
  configure({ empty: '工作记录', meId: '', me: '' });
  clock('2026-12-14T20:00');
  await jobs.tick();
  expect(store.reports).toHaveLength(0);
});

it.each([{ meId: '', me: '' }, { meId: 'gone@test' }, { ignored: ['me@test'] }])('本人身份失效时暂停日报，不生成含私人记录的草稿 %j', async (patch) => {
  project('one');
  note('2026-12-14');
  configure({ ...patch, autoAI: true, empty: '草稿' });
  clock('2026-12-14T20:00');
  await jobs.tick();
  expect(store.config.auto).toBe(false);
  expect(store.config.autoAI).toBe(false);
  expect(store.reports).toHaveLength(0);
  expect(summarize).not.toHaveBeenCalled();
  expect(store.logs.some(x => x.type === '计划异常')).toBe(true);
});

it('主项目停用时关联副本不进入同步队列，显式指定副本也不绕过停用', async () => {
  project('main');
  project('copy');
  for (const p of store.projects)
    store.put('project', p.id, { ...p, enabled: p.id === 'copy', link: p.id === 'copy' ? 'main' : '' });
  await jobs.synchronize();
  await jobs.synchronize(['copy']);
  expect(sync).not.toHaveBeenCalled();
});
