import type { Filter, Row, SavedWork, WorkAction, WorkFeedback, WorkView } from '@gitpulse/shared';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { applyWork, readWork } from '@gitpulse/database/work-items';
import { stats } from '@gitpulse/git-engine';
import { createReport } from '@gitpulse/report-engine';
import { dailyUpdate } from '@gitpulse/report-engine/daily';
import { reportProgress } from '@gitpulse/report-engine/progress';
import { suggestWork } from '@gitpulse/report-engine/suggestions';
import { readBoard } from '@gitpulse/report-engine/workday';
import { conciseProgress, configSchema, day, organizeWork, personalDay, projectSchema } from '@gitpulse/shared';
import { expect, it } from 'vitest';
import { buildApplication } from '../../apps/server/src/app';
import { reportVersions } from '../../apps/server/src/modules/reports/reports.service';

const date = day(Date.now(), 'UTC');
const filter: Filter = { from: date, to: date, people: [], ids: [], team: '', group: '', tag: '' };
function row(pid: string, hash: string, subject: string): Row {
  return {
    pid,
    hash,
    subject,
    source: pid,
    date,
    ts: 1,
    files: [{ path: 'src/pay.vue', add: 1, del: 0, binary: false }],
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
  };
}
it('只按同一编号空间关联，重复同步不增量，模糊和被排除来源不串联', () => {
  const a = row('a', '1', 'feat: PAY-42 尝试修复回调');
  const b = row('b', '2', 'PAY-42 回调未通过');
  const c = row('a', '3', 'fix');
  const d = row('a', '4', 'PAY-42 PAY-53');
  const rows = [a, b, c, d, a, { ...c, hash: '5', reason: '排除' }];
  expect(organizeWork(rows, [], [], 'UTC')).toHaveLength(4);
  const space = new Map([
    ['a', 'store'],
    ['b', 'store'],
  ]);
  const result = organizeWork(rows, [], [], 'UTC', [], space);
  expect(result).toHaveLength(3);
  expect(result[0].title).toContain('尝试');
  expect(result[0].facts).toHaveLength(2);
  expect(result[1].title).toBe('pay 调整');
});
it('保留混合编号，清理单编号括号，区分不同提交范围', () => {
  const rows = [
    row('a', '1', 'feat: [PAY-42] 禁止返回 []'),
    row('a', '2', 'PAY-42 CASE-25 联调'),
    row('a', '3', 'fix(web): 校验重复请求'),
    row('a', '4', 'fix(api): 校验重复请求'),
  ];
  const work = organizeWork(rows, [], [], 'Asia/Shanghai');
  expect(work.map(i => i.title)).toEqual(['PAY-42 · 禁止返回 []', 'PAY-42 CASE-25 联调', '校验重复请求', '校验重复请求']);
  expect(work[0].facts[0].time).toBe('08:00');
});
it('具体主题在同日短时间有共同文件才配对，重复、竞争、人工移出和弱标题不串联', () => {
  const a = row('a', '1', '【支付回调】尝试补签名');
  const b = row('a', '2', '支付回调：联调未通过');
  const work = (rows: Row[], saved: SavedWork[] = []) => organizeWork(rows, [], saved, 'UTC');
  const pair = work([a, b, a]);
  expect(pair).toHaveLength(1);
  expect(pair[0].reason).toContain('支付回调');
  expect(pair[0].facts.map(f => f.text)).toEqual([a.subject, b.subject]);
  expect(work([a, { ...b, ts: a.ts + 10801 }])).toHaveLength(2);
  expect(work([a, { ...b, date: '2000-01-01' }])).toHaveLength(2);
  expect(work([a, { ...b, pid: 'b' }])).toHaveLength(2);
  expect(work([a, b, { ...b, hash: '3', subject: '支付回调：退款异常' }])).toHaveLength(3);
  expect(work([a, b].map(r => ({ ...r, files: [{ ...r.files[0], path: 'src/common/http.ts' }] })))).toHaveLength(2);
  for (const path of ['yarn.lock', 'Cargo.lock', 'poetry.lock', 'data.generated.ts', 'README.md', 'README', 'CHANGELOG']) {
    const rows = [a, b].map(r => ({ ...r, files: [{ ...r.files[0], path }, { ...r.files[0], path: `${r.hash}.ts` }] }));
    expect(work(rows)).toHaveLength(2);
  }
  expect(work([a, b].map(r => ({ ...r, files: [{ ...r.files[0], path: 'src/clock.ts' }] })))).toHaveLength(1);
  for (const label of ['日常维护', '版本更新', 'chore']) {
    expect(work([{ ...a, subject: `【${label}】修复登录` }, { ...b, subject: `【${label}】调整退款` }])).toHaveLength(2);
  }
  expect(work([a, b], [{ id: 'split', refs: [{ key: 'c:a:1', pid: 'a', date }], title: '', pinned: 0, finished: 0, plan: '' }])).toHaveLength(2);
  for (const subject of ['update code', 'fix bugs', '修改代码！', 'wip']) {
    expect(work([{ ...a, subject }, { ...b, subject }])).toHaveLength(2);
  }
  expect(work([{ ...a, subject: '核实回调参数。' }, { ...b, subject: '核实回调参数' }])).toHaveLength(1);
});
it('同范围内有共同业务文件的具体对象，保留不同动作原文', () => {
  const a = row('a', '1', 'feat(stats): 支持派生项目的上游关系');
  const b = row('a', '2', 'fix(stats): 派生项目按补丁识别重复提交');
  a.files.push({ ...a.files[0], path: 'docs/guide.md' });
  expect(organizeWork([a, b], [], [], 'UTC')).toHaveLength(1);
  expect(organizeWork([a, { ...b, subject: 'fix(stats): 其他项目按补丁识别重复提交' }], [], [], 'UTC')).toHaveLength(2);
});
it('同一对象的不同动作要求整组有共同文件和兼容范围', () => {
  const a = row('a', '1', '完善支付回调接口校验');
  const b = row('a', '2', '修正支付回调参数校验');
  const c = row('a', '3', 'fix(web): 修复支付回调状态展示');
  const work = (rows: Row[]) => organizeWork(rows, [], [], 'UTC');
  const group = work([a, b, c]);
  expect(group).toHaveLength(1);
  expect(group[0].title).toBe('支付回调');
  expect(work([{ ...a, subject: `feat(api): ${a.subject}` }, b, c])).toHaveLength(3);
  expect(work([a, { ...b, subject: '修正退款回调参数校验' }])).toHaveLength(2);
  expect(work([a, { ...b, ts: 10802 }])).toHaveLength(2);
  expect(work([a, { ...b, pid: 'd' }])).toHaveLength(2);
  const saved: SavedWork = {
    id: 'keep',
    title: '',
    titleSource: 'c:a:1',
    pinned: 0,
    plan: '',
    finished: 0,
    refs: [{ key: 'c:a:1', pid: 'a', date }],
  };
  const later = { ...a, hash: '4', subject: `${a.subject}。`, date: '2030-05-10' };
  const retained = organizeWork([later, a], [], [saved], 'UTC');
  expect(retained).toHaveLength(1);
  expect(retained[0].title).toBe(a.subject);
  const rollback = { ...b, subject: '回滚支付回调参数调整' };
  for (const rows of [[a, rollback], [rollback, a]])
    expect(work(rows)[0].title).toBe(rollback.subject);
  const pending = { ...c, subject: '修复支付回调状态展示待验证' };
  expect(work([a, pending])[0].title).toBe(pending.subject);
  expect(work([pending, rollback])[0].title).toBe(rollback.subject);
  const another = { ...a.files[0], path: 'src/retry.ts' };
  expect(work([a, { ...b, files: [...b.files, another] }, { ...c, files: [another] }])).toHaveLength(3);
});
function sameNameProjects(store: Store) {
  store.put('config', 'main', { ...store.config, me: 'Lin', zone: 'UTC' });
  const mine = { ...filter, people: ['Lin'] };
  const data = stats(store, filter);
  data.status = '完整';
  for (const id of ['a', 'b'])
    store.put('project', id, { id, name: '商城', enabled: true });
  const base = createReport(store, data, mine, '日报', '事项');
  store.put('report', base.id, base);
  return { mine, data, base };
}
it('同一事项的代码和验证记录共用项目及标题，补入保留层级、风险与简洁摘录位置', () => {
  const store = new Store(mkdtempSync(join(tmpdir(), 'gp-mixed-')));
  try {
    const { mine, data, base } = sameNameProjects(store);
    const note = { id: randomUUID(), pid: 'a', date, time: '10:30', category: '评审', text: '支付回调：验签未通过\n- 等待复核' };
    store.put('note', note.id, note);
    data.rows = ['支付回调：修复签名参数', 'feat(app): 重试入口增加提示', '支付回调：回滚重试'].map((subject, i) => ({
      ...row('a', String(i), subject),
      ts: Date.parse(date) / 1000 + (9 + i) * 3600,
    }));
    data.metrics.count = data.rows.length;
    const refs = data.rows.map(r => ({ pid: r.pid, date, key: `c:a:${r.hash}` }));
    const retained = { id: randomUUID(), title: '支付回调', titleSource: refs[0].key, pinned: 0, finished: 0, plan: '不要引用计划' };
    const book = readWork(store, store.config);
    const save = (pid: string, title = retained.title) => {
      store.put('note', note.id, { ...note, pid });
      const item = { ...retained, title, refs: [...refs, { key: `n:${note.id}`, pid, date }] };
      store.put('personal-work', book.owner, { ...book, items: [item] });
    };
    const generate = () => createReport(store, data, mine, '日报', '事项', '', () => data);
    save('a');
    const report = generate();
    expect(report.body).toContain('## 支付回调 · 商城\n\n- 支付回调：修复签名参数\n- 功能（app） · 重试入口增加提示\n- 10:30 · 评审 · 支付回调：验签未通过\n  - 等待复核\n- 支付回调：回滚重试');
    expect(report.body).not.toContain('不要引用计划');
    expect(report.refs).toHaveLength(4);
    expect(report.metrics.count).toBe(3);
    const preview = dailyUpdate(store, base, () => data);
    expect(preview.text).toContain('- 商城 · 支付回调\n  - 支付回调：修复签名参数');
    expect(preview.text).toContain('验签未通过\n    - 等待复核\n  - 支付回调：回滚重试');
    expect(preview.text.match(/商城/g)).toHaveLength(1);
    save('b');
    const separate = dailyUpdate(store, base, () => data);
    expect(separate.text).not.toContain('\n  - 支付回调：修复');
    expect(separate.text.match(/商城/g)).toHaveLength(4);
    save('a', '');
    expect(generate().body).toContain('## 工作进展 · 商城');
    save('a');
    const next = dailyUpdate(store, base, () => data, { token: preview.token, text: preview.text });
    const summary = store.reportSummaries().find(r => r.id === next.id)!;
    const brief = conciseProgress(summary);
    expect(brief).toContain('- 商城 · 支付回调\n  - 修复签名参数\n  - 重试入口增加提示');
    expect(brief).toContain('支付回调：回滚重试');
    expect(brief).toContain('10:30 · 评审 · 支付回调：验签未通过');
    expect(next.refs).toHaveLength(4);
    expect(store.get<{ body: string }>('report', base.id)?.body).toBe(base.body);
  }
  finally {
    store.db.close();
    rmSync(store.dir, { recursive: true, force: true });
  }
});
it.each(['初稿', '补入', '改写补入'])('混合事项%s只对实际列出的同项目提交提示同题，正文改写后失效', (mode) => {
  const store = new Store(mkdtempSync(join(tmpdir(), 'gp-repeat-')));
  try {
    const { mine, data, base } = sameNameProjects(store);
    const subject = '修复验签参数展示';
    data.rows = [row('a', '1', subject), row('b', '2', '修改登录页面')];
    const id = randomUUID();
    store.put('note', id, { id, date, time: '10:00', pid: 'a', category: '其他', text: '联调待验收' });
    const book = readWork(store, store.config);
    const refs = ['c:a:1', `n:${id}`].map(key => ({ key, pid: 'a', date }));
    const item = { id: randomUUID(), title: '支付联调', refs, pinned: 0, finished: 0, plan: '' };
    store.put('personal-work', book.owner, { ...book, items: [item] });
    const preview = dailyUpdate(store, base, () => data);
    const report = mode === '初稿'
      ? createReport(store, data, mine, '日报', '事项')
      : dailyUpdate(store, base, () => data, { token: preview.token, text: mode === '补入' ? preview.text : '自定义进展' });
    store.put('report', report.id, report);
    for (const pid of ['a', 'b']) {
      const rows = [...data.rows, { ...row(pid, '3', subject), files: [] }];
      const follow = dailyUpdate(store, report, () => ({ ...data, rows }));
      const repeated = pid === 'a' && mode !== '改写补入';
      expect(follow.commits).toBe(1);
      expect(follow.repeated).toEqual(repeated ? [`商城 · ${subject}`] : []);
      expect(follow.text.includes(subject)).toBe(!repeated);
    }
    const edited = reportVersions(store).edit(report.id, '另写的内容', '');
    expect(edited.dailyBase?.mixedCommits).toBeUndefined();
  }
  finally {
    store.db.close();
    rmSync(store.dir, { recursive: true, force: true });
  }
});
it('人工命名按项目合写短动作，保留原始顺序、限定语、来源和统计', () => {
  const store = new Store(mkdtempSync(join(tmpdir(), 'gp-named-')));
  try {
    store.put('config', 'main', { ...store.config, zone: 'UTC' });
    const render = (title: string, inputs: [string, string][]) => {
      const data = stats(store, filter);
      data.rows = inputs.map(([pid, subject], i) => ({ ...row(pid, String(i), subject), ts: (i + 1) * 60 }));
      data.metrics.count = inputs.length;
      const book = readWork(store, store.config);
      const refs = data.rows.map(r => ({ pid: r.pid, date, key: `c:${r.pid}:${r.hash}` }));
      store.put('personal-work', book.owner, { ...book, items: [{ id: randomUUID(), title, refs, finished: 0, pinned: 0, plan: '' }] });
      return createReport(store, data, filter, '日报', '事项', '', stats);
    };
    const result = render('支付回调联调', [
      ['web', '修改签名参数'],
      ['web', '调整验签逻辑'],
      ['web', 'fix: 修复回调异常'],
      ['api', '核对签名字段'],
      ['api', '调整回调接口'],
    ]);
    expect(result.body).toContain('## 支付回调联调\n\n- web · 修改签名参数、调整验签逻辑、修复回调异常\n- api · 核对签名字段、调整回调接口');
    expect(result.details?.map(d => d[4])).toEqual(['修改签名参数', '调整验签逻辑', 'fix: 修复回调异常', '核对签名字段', '调整回调接口']);
    expect(result.metrics.count).toBe(5);
    const grouped = render('支付回调', [['api', '完善支付回调接口校验'], ['api', '修正支付回调参数校验']]);
    expect(grouped.body).toContain('## 支付回调\n\n- api · 完善接口校验、修正参数校验');
    for (const subject of ['调整失败，准备回滚', '修复尝试未通过', 'fix!: 修复旧协议', '排查原因待验证', '调整方案待确认']) {
      const report = render('支付回调', [['a', '调整签名参数'], ['a', subject]]);
      expect(report.body).toContain(`- a · 调整签名参数\n- a · ${subject}`);
    }
    const corrected = render('收银台支付', [['a', '修正支付回调参数校验'], ['a', 'fix(web): 修复支付回调状态展示']]);
    expect(corrected.body).toContain('- a · 修正支付回调参数校验、修复支付回调状态展示（web）');
    const docs = render('支付回调', [['a', '调整签名参数'], ['a', 'docs: 完善支付回调接口说明']]);
    expect(docs.body).toContain('- a · 调整签名参数\n- a · 文档 · 完善支付回调接口说明');
    const long = render('支付回调', Array.from({ length: 5 }, (_, i) => ['a', `调整参数${i}`]));
    expect(long.body.match(/^- a · /gm)).toHaveLength(5);
    const repeated = render('支付回调', [['a', '核对签名'], ['a', '核对签名'], ['a', '调整参数']]);
    expect(repeated.body).toContain('核对签名（2 次提交）');
  }
  finally {
    store.db.close();
    rmSync(store.dir, { recursive: true, force: true });
  }
});

it('事项日报按业务对象表述动作，保留原始明细、回滚和重复次数', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-goals-'));
  const store = new Store(dir);
  try {
    store.put('config', 'main', { ...store.config, zone: 'UTC' });
    const report = (subjects: string[]) => {
      const data = stats(store, filter);
      data.rows = subjects.map((subject, index) => ({ ...row('a', String(index), subject), ts: 60 * (index + 1) }));
      data.metrics.count = data.rows.length;
      return createReport(store, data, filter, '日报', '事项', '', stats);
    };
    const source = ['完善支付回调接口校验', '修正支付回调参数校验', 'fix(web): 修复支付回调状态展示'];
    const result = report(source);
    expect(result.body).toContain('支付回调 · 完善接口校验、修正参数校验、修复状态展示（web）');
    expect(result.body.match(/支付回调/g)).toHaveLength(1);
    expect(result.details?.map(r => r[4])).toEqual(source);
    const daily = report(['fix(web): 修复卡片换行', 'feat: 支持导出筛选结果', 'fix: 尝试修复未通过']);
    expect(daily.body).toContain('修复卡片换行（web）');
    expect(daily.body).not.toContain('feat: 支持导出筛选结果');
    expect(daily.body).toContain('支持导出筛选结果');
    expect(daily.body).toContain('fix: 尝试修复未通过');
    const labels = report(['docs(api): 补充验签说明', 'chore: 升级依赖', 'build: 调整打包选项', 'docs: 记录失败原因', 'build!: 升级运行环境']);
    expect(labels.body).toContain('文档（api） · 补充验签说明');
    expect(labels.body).toContain('维护 · 升级依赖');
    expect(labels.body).toContain('构建 · 调整打包选项');
    expect(labels.body).toContain('docs: 记录失败原因');
    expect(labels.body).toContain('build!: 升级运行环境');
    const rollback = report([source[0], '回滚支付回调参数调整']);
    expect(rollback.body).toContain('## 回滚支付回调参数调整');
    expect(rollback.body).toContain('完善支付回调接口校验');
    const reapply = report(['feat(app): 订单列表增加导出', '回滚订单导出', 'feat(app): 订单列表增加导出']);
    expect(reapply.body).toContain('00:01 · 功能（app） · 订单列表增加导出');
    expect(reapply.body).toContain('00:02 · 回滚订单导出');
    expect(reapply.body).toContain('00:03 · 功能（app） · 订单列表增加导出');
    expect(reapply.body).not.toContain('（2 次提交）');
    const categories = report(['feat(cart): 购物车显示优惠金额', 'perf: 缩短订单查询耗时', 'fix: 核对支付状态', 'docs: 退款接入说明', 'feat!: 移除旧版接口']);
    expect(categories.body).toContain('功能（cart） · 购物车显示优惠金额');
    expect(categories.body).toContain('性能 · 缩短订单查询耗时');
    expect(categories.body).toContain('fix: 核对支付状态');
    expect(categories.body).toContain('文档 · 退款接入说明');
    expect(categories.body).toContain('feat!: 移除旧版接口');
    const refund = report(['新增订单退款接口', '修复订单退款状态异常', '补充订单退款超时校验']);
    expect(refund.body).toContain('订单退款 · 新增接口、修复状态异常、补充超时校验');
    const module = report(['feat(cart): 购物车展示多种币种', 'feat(cart): 购物车支持切换门店']);
    expect(module.body).toContain('cart · 功能 · 购物车展示多种币种、购物车支持切换门店');
    expect(module.details).toHaveLength(2);
    const progress = report([
      'feat(app): 订单列表增加导出',
      'feat(app): 用户列表增加筛选',
      'feat(cart): 购物车展示优惠金额',
      'docs: 记录验收结果',
      'feat: 支付接口待验证',
      '回滚支付接口',
      '回滚支付接口',
      '功能（app） · 人工保留（2 次提交）',
    ]);
    store.put('report', progress.id, progress);
    const summary = store.reportSummaries()[0];
    const short = conciseProgress(summary)!;
    expect(short).toContain('- 订单列表增加导出');
    expect(short).toContain('- 用户列表增加筛选');
    expect(short).toContain('功能（cart） · 购物车展示优惠金额');
    expect(short).toContain('文档 · 记录验收结果');
    expect(short).toContain('feat: 支付接口待验证');
    expect(short).toContain('回滚支付接口（2 次提交）');
    expect(short).toContain('功能（app） · 人工保留（2 次提交）');
    expect(summary.body).toContain('功能（app） · 用户列表增加筛选');
    const separate = report(['feat(app): 完善联系人名片', 'feat(app): 完善文件发送']);
    expect(separate.body).not.toContain('、');
    expect(report(['feat(app): 订单列表增加导出', 'feat(app): 用户列表增加筛选']).body).not.toContain('、');
    for (const subject of ['购物车支持切换门店待联调', '购物车尝试修改', '购物车优化无效', '购物车修复待测试', '购物车无法下单', '购物车待验收', '购物车不能支付']) {
      const pending = report(['feat(cart): 购物车展示多种币种', `feat(cart): ${subject}`]);
      expect(pending.body).not.toContain('、');
      expect(pending.body).toContain(subject);
    }
    const duplicate = report([source[0], source[0]]);
    expect(duplicate.body.match(/完善支付回调接口校验/g)).toHaveLength(1);
    expect(duplicate.body).toContain('2 次提交');
    expect(duplicate.details).toHaveLength(2);
  }
  finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('日报按原题合写独立提交，跨项目、纠正和回滚隔离，补入同题可核对', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-repeat-'));
  const store = new Store(dir);
  try {
    store.put('config', 'main', { ...store.config, zone: 'UTC' });
    const subject = 'feat(app): 订单列表增加导出';
    const material = (...subjects: string[]) => {
      const data = stats(store, filter);
      data.rows = subjects.map((s, i) => ({
        ...row('a', String(i), s),
        files: [{ path: `src/file${i}.ts`, add: 1, del: 0, binary: false }],
        ts: Date.parse(date) / 1000 + 60 * i,
      }));
      data.metrics.count = subjects.length;
      return data;
    };
    const data = material(subject, '优化登录页配色', subject, subject);
    const report = () => createReport(store, data, filter, '日报', '事项', '', stats);
    const first = report();
    expect(first.body.match(/订单列表增加导出/g)).toHaveLength(1);
    expect(first.body).toContain('订单列表增加导出（3 次提交）');
    expect(first.body).toContain('优化登录页配色');
    expect(first.refs).toHaveLength(4);
    expect(first.details).toHaveLength(4);
    expect(readBoard(store, filter, stats, data).view.items).toHaveLength(4);
    expect(reportProgress(store, data, filter, stats).flatMap(e => e.ordered)).toHaveLength(4);
    const other = 'feat(app): 订单列表增加筛选';
    const actions = material(subject, other, subject);
    const grouped = createReport(store, actions, filter, '日报', '事项');
    expect(grouped.body).toContain('订单列表增加导出（2 次提交）');
    expect(grouped.body).toContain('订单列表增加筛选');
    store.put('report', first.id, first);
    const short = conciseProgress(store.reportSummaries()[0]);
    expect(short).toContain('- 订单列表增加导出');
    expect(short).not.toContain('3 次提交');
    const late = material(...data.rows.map(r => r.subject), subject);
    expect(dailyUpdate(store, first, () => late).repeated).toHaveLength(1);
    const reapplied = material(...data.rows.map(r => r.subject), '回滚订单导出', subject);
    const update = dailyUpdate(store, first, () => reapplied);
    expect(update.text).toContain('回滚订单导出');
    expect(update.text).toContain('订单列表增加导出');
    expect(update.repeated).toEqual([]);
    const additional = 'feat(app): 订单列表增加打印';
    const appended = material(...data.rows.map(r => r.subject), additional, other, additional);
    const pending = dailyUpdate(store, first, () => appended);
    expect(pending.text).toContain('订单列表增加打印（2 次提交）');
    expect(pending.text).toContain('订单列表增加筛选');
    const edited = reportVersions(store).edit(first.id, first.body.replace('增加导出', '改写'), '');
    expect(dailyUpdate(store, edited, () => late).text).toContain('订单列表增加导出');
    data.rows[3].pid = 'b';
    expect(report().body.match(/订单列表增加导出/g)).toHaveLength(2);
    data.rows.pop();
    data.metrics.count--;
    data.rows[1].subject = '回滚订单导出';
    expect(report().body.match(/订单列表增加导出/g)).toHaveLength(2);
    data.rows[1].subject = '优化登录页配色';
    const book = readWork(store, store.config);
    store.put('personal-work', book.owner, { ...book, feedback: [{ pid: 'a', accepted: false, id: 'c:a:0', other: 'c:a:2' }] });
    expect(report().body.match(/订单列表增加导出/g)).toHaveLength(2);
    store.put('personal-work', book.owner, book);
    for (const s of ['fix', 'fix(app): 修改', '尝试更新待验证', 'feat!：移除旧接口']) {
      const separate = createReport(store, material(s, s), filter, '日报', '事项');
      expect(separate.body).not.toContain('（2 次提交）');
    }
  }
  finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('拒绝只阻止冲突的自动关联，保留人工归属和其他来源的正常匹配', () => {
  const rows = ['1', '2', '3'].map(hash => row('a', hash, '支付回调核对参数'));
  const kept = {
    id: randomUUID(),
    title: '支付核对',
    refs: [{ key: 'c:a:1', pid: 'a', date }],
    pinned: 0,
    finished: 0,
    plan: '',
  };
  const feedback = [{ id: 'c:a:2', other: 'c:a:1', pid: 'a', accepted: false }];
  for (const sources of [rows, [...rows].reverse()]) {
    const items = organizeWork(sources, [], { items: [kept], feedback }, 'UTC');
    expect(items).toHaveLength(2);
    const named = items.find(i => i.id === kept.id)!;
    expect(named.title).toBe(kept.title);
    expect(named.facts.map(f => f.hash).sort()).toEqual(['1', '3']);
    expect(items.find(i => i.id === 'c:a:2')?.facts).toHaveLength(1);
  }
});

it('跨日拒绝在重新分日后仍隔离来源，撤销、手工合并和再次拆分同步影响工作台与日报', () => {
  const store = new Store(mkdtempSync(join(tmpdir(), 'gp-reject-')));
  try {
    store.put('config', 'main', { ...store.config, zone: 'UTC' });
    const data = stats(store, filter);
    const midnight = Date.parse(date) / 1000;
    const previous = day((midnight - 60) * 1000, 'UTC');
    const a = { ...row('a', '1', '【支付回调】核对签名'), ts: midnight - 60 };
    const b = { ...row('a', '2', '支付回调：联调结果'), ts: midnight + 60 };
    const original = [{ ...a, date: previous }, b];
    const prior = organizeWork(original, [], [], 'UTC');
    const [hint] = suggestWork(prior, original, date, [], previous);
    expect(hint.previousKey).toBe('c:a:1');
    const vote = { id: hint.previousKey!, other: hint.other, pid: hint.pid, accepted: false };
    const reject = () => applyWork(store, readWork(store, store.config), prior, { type: 'reject', id: hint.id, other: hint.other }, Date.now(), undefined, vote);
    reject();
    store.put('config', 'main', { ...store.config, zone: 'Asia/Shanghai' });
    data.rows = [b, a];
    const board = () => readBoard(store, filter, stats, data);
    const check = (count: number) => {
      expect(board().view.items).toHaveLength(count);
      for (const reader of [undefined, stats]) {
        const entries = reportProgress(store, data, filter, reader);
        expect(entries).toHaveLength(count);
        expect(entries.flatMap(e => e.ordered.map(f => f.hash)).sort()).toEqual(['1', '2']);
      }
    };
    check(2);
    const act = (action: WorkAction) => {
      const { data, view } = board();
      applyWork(store, data, view.items, action, Date.now());
    };
    act({ type: 'undo' });
    check(1);
    reject();
    act({ type: 'resetRanking' });
    check(2);
    act({ type: 'merge', id: vote.id, other: vote.other, title: '收银台联调' });
    check(1);
    expect(board().view.items[0].title).toBe('收银台联调');
    act({ type: 'split', id: board().view.items[0].id, key: vote.other });
    check(2);
    expect(readWork(store, store.config).feedback[0].accepted).toBe(false);
  }
  finally {
    store.db.close();
    rmSync(store.dir, { recursive: true, force: true });
  }
});
it('无工单跨日提示要求同项目、同主题、共同模块和唯一目标，尊重人工决定', () => {
  const past = day(Date.parse(date) - 3 * 86400000, 'UTC');
  const a = { ...row('a', '1', '【支付回调】核对签名'), date: past };
  const b = row('a', '2', '支付回调：联调结果');
  const rows = [a, b];
  const items = organizeWork(rows, [], [], 'UTC');
  const prior = items.find(i => i.facts[0].date === past)!;
  const current = items.find(i => i !== prior)!;
  const hints = (data: Row[]) => suggestWork(organizeWork(data, [], [], 'UTC'), data, date, [], past).filter(h => h.previousKey);
  expect(hints(rows)).toMatchObject([{ id: prior.id, other: current.id, previousKey: prior.facts[0].key }]);
  expect(hints([a, { ...b, pid: 'b' }])).toHaveLength(0);
  expect(hints([a, { ...b, files: [{ ...b.files[0], path: 'common/utils.ts' }] }])).toHaveLength(0);
  expect(hints([a, { ...b, subject: 'PAY-42 支付回调：联调结果' }])).toHaveLength(0);
  expect(hints([a, b, { ...a, hash: '3', subject: '支付回调：检查参数', ts: 20000 }])).toHaveLength(0);
  expect(suggestWork(items, rows, date, [], '2000-01-01')).toHaveLength(0);
  const saved = { ...prior, named: true, title: '支付验证', id: randomUUID() };
  const earlier = { ...prior.facts[0], key: 'c:a:0', hash: '0', date: day(Date.parse(past) - 86400000, 'UTC') };
  const thread = { ...prior, id: randomUUID(), facts: [...prior.facts, earlier] };
  expect(suggestWork([thread, current], rows, date, [], past)).toMatchObject([{ id: thread.id, previousKey: prior.id }]);
  expect(suggestWork([{ ...thread, incomplete: true, pinned: 1 }, current], rows, date, [], past)).toHaveLength(0);
  expect(suggestWork([{ ...prior, id: randomUUID() }, current], rows, date, [], past)).toHaveLength(0);
  const vote = { id: prior.id, other: current.id, pid: 'a', accepted: false };
  expect(suggestWork([saved, current], rows, date, [vote], past)).toHaveLength(0);
  expect(suggestWork([{ ...saved, finished: 1 }, current], rows, date, [], past)).toHaveLength(0);
  expect(suggestWork([saved, { ...current, id: randomUUID() }], rows, date, [], past)).toHaveLength(0);
});

it('跨日采纳复用已命名事项，拒绝记来源，日报只保留今天的记录', async () => {
  const store = new Store(mkdtempSync(join(tmpdir(), 'gp-resume-')));
  store.put('config', 'main', { ...store.config, zone: 'UTC' });
  const { app } = await buildApplication(store, 47839, join(store.dir, 'web'));
  try {
    const previous = day(Date.parse(date) - 5 * 86400000, 'UTC');
    for (const [when, text] of [[previous, '【支付回调】旧环境未通过'], [date, '支付回调：新环境复查']]) {
      const id = randomUUID();
      store.put('note', id, { id, date: when, text, pid: '', category: '其他', time: '10:05' });
    }
    const call = (path: string, payload: object) => app.inject({
      method: 'POST',
      url: `/api/work/${path}`,
      headers: { 'host': '127.0.0.1:47839', 'x-gitpulse': '1' },
      payload,
    });
    const list = async () => (await call('list', filter)).json<WorkView>();
    const change = async (action: object) => {
      const res = await call('change', { filter, version: (await list()).version, action });
      expect(res.statusCode, res.body).toBe(200);
    };
    const first = (await list()).suggestions[0];
    await change({ ...first, type: 'accept' });
    expect((await list()).items[0].title).toBe('支付回调');
    await change({ type: 'undo' });
    await change({ type: 'rename', id: first.id, title: '收银台联调' });
    const hint = (await list()).suggestions[0];
    expect(hint.id).not.toBe(first.id);
    await change({ ...hint, type: 'reject' });
    expect(readWork(store, store.config).feedback[0].id).toBe(first.id);
    expect((await list()).suggestions).toEqual([]);
    await change({ type: 'undo' });
    await change({ ...hint, type: 'accept' });
    const joined = (await list()).items;
    expect(joined).toHaveLength(1);
    expect(joined[0]).toMatchObject({ title: '收银台联调', pinned: 0 });
    expect(joined[0].facts).toHaveLength(2);
    const report = createReport(store, stats(store, filter), filter, '日报', '事项', '', stats);
    expect(report.body).toContain('新环境复查');
    expect(report.body).not.toMatch(/旧环境|收银台联调/);
    await change({ type: 'undo' });
    expect((await list()).suggestions).toEqual([hint]);
  }
  finally {
    await app.close();
    rmSync(store.dir, { recursive: true, force: true });
  }
});

it('同项目同一模块两次一致反馈仅改变排序，反例取消偏好', () => {
  const rows = ['支付回调', '佣金审计'].flatMap((topic, i) =>
    ['接口校验', '样式调整'].map((suffix, j) => ({
      ...row('a', String(i * 2 + j), `【${topic}】${suffix}`),
      files: [{ ...row('a', '', '').files[0], path: `src/${i}.vue` }],
      ts: 1 + j * 14400,
    })),
  );
  const items = organizeWork(rows, [], [], 'UTC');
  expect(items).toHaveLength(4);
  const hints = suggestWork(items, rows, date, []);
  expect(hints).toHaveLength(2);
  const vote = (id: string, accepted: boolean) => ({ id, other: `${id}x`, pid: 'a', module: hints[1].module, accepted });
  const yes = [vote('a', true), vote('b', true)];
  expect(suggestWork(items, rows, date, yes)[0].id).toBe(hints[1].id);
  expect(suggestWork(items, rows, date, [...yes, vote('c', false)])[0].id).toBe(hints[0].id);
  expect(suggestWork(items, rows, date, [vote('a', true)])[0].id).toBe(hints[0].id);
  expect(suggestWork(items, rows, '2000-01-01', [])).toHaveLength(0);
  expect(items).toHaveLength(4);
});
it('跨日排序与同日隔离，重叠反馈不重复计票，反例与清除立即还原', () => {
  const past = '2020-01-01';
  const rows = ['支付回调', '佣金审计'].flatMap((topic, i) =>
    [past, date].map((when, j) => ({
      ...row('a', String(i * 2 + j), `【${topic}】${j ? '核对签名' : '排查失败'}`),
      date: when,
      files: [{ ...row('a', '', '').files[0], path: `src/${i}.vue` }],
      ts: 1 + j * 14400,
    })),
  );
  const hints = (data: Row[], history: WorkFeedback[] = []) =>
    suggestWork(organizeWork(data, [], [], 'UTC'), data, date, history, past);
  const original = hints(rows);
  expect(original).toHaveLength(2);
  const target = original[1];
  expect(target.module).toBeTruthy();
  const vote = (id: string, other: string, accepted = true) => ({ id, other, accepted, module: target.module, pid: 'a' });
  const overlap = [vote('A', 'B'), vote('A', 'C'), vote('A', 'D')];
  expect(hints(rows, overlap)).toEqual(original);
  const feedback = [...overlap, vote('B', 'D')];
  for (const history of [feedback, [...feedback].reverse()]) {
    expect(hints(rows, history)[0]).toMatchObject({ id: target.id, reason: expect.stringContaining('多次采纳') });
  }
  expect(hints(rows, [...feedback, vote('E', 'F', false)])).toEqual(original);
  expect(hints(rows, feedback.map(v => ({ ...v, module: undefined })))).toEqual(original);
  expect(hints(rows, feedback.map(v => ({ ...v, accepted: false })))[1].reason).toContain('多次拒绝');
  const sameDay = rows.map(r => ({ ...r, date }));
  expect(hints(sameDay)).toHaveLength(2);
  expect(hints(sameDay, feedback)).toEqual(hints(sameDay));
  const otherProject = rows.map(r => ({ ...r, pid: 'b' }));
  expect(hints(otherProject, feedback)).toEqual(hints(otherProject));
});
it('同组件工单的短提交只给建议，路径歧义、公共目录和过时来源不推荐', () => {
  const a = row('a', '1', 'feat(pay): PAY-42 支付失败允许重试');
  const b = { ...row('a', '2', 'fix'), ts: 721 };
  const hints = (rows: Row[]) => suggestWork(organizeWork(rows, [], [], 'UTC'), rows, date, []);
  expect(hints([b, a])[0].reason).toContain('PAY-42');
  expect(hints([a, { ...b, ts: 902 }])).toHaveLength(0);
  expect(hints([a, b, { ...a, hash: '3', subject: 'PAY-12 退款' }])).toHaveLength(0);
  expect(hints([a, b].map(r => ({ ...r, files: [{ ...r.files[0], path: 'common/http.ts' }] })))).toHaveLength(0);
  expect(hints([a, { ...b, pid: 'other' }])).toHaveLength(0);
  const many = Array.from({ length: 4 }, (_, i) => [a, b].map(r => ({ ...r, pid: String(i) }))).flat();
  expect(hints(many)).toHaveLength(4);
});
it('显式勾选记录不会把团队变成本人', () => {
  const c = configSchema.parse({});
  expect(personalDay({ ...filter, includeNotes: true, team: 'A' }, c, true)).toBe(false);
  expect(personalDay(filter, c, false)).toBe(false);
});
it('旧库无写入，关联、纠正、撤销与草稿在重开后保持独立，删除来源后无法恢复标题', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-work-'));
  const store = new Store(dir);
  store.put('config', 'main', { ...store.config, zone: 'UTC' });
  const { app } = await buildApplication(store, 47839, join(dir, 'web'));
  try {
    const call = (path: string, payload: object) =>
      app.inject({
        method: 'POST',
        url: `/api/${path}`,
        headers: { 'host': '127.0.0.1:47839', 'x-gitpulse': '1' },
        payload,
      });
    const list = async () => {
      const r = await call('work/list', filter);
      expect(r.statusCode, r.body).toBe(200);
      return r.json<WorkView>();
    };
    const change = async (v: WorkView, action: object) =>
      call('work/change', { action, filter, version: v.version });
    const before = store.changeToken;
    expect((await list()).items).toEqual([]);
    expect(store.changeToken).toEqual(before);
    const hintNotes = [];
    for (const text of ['【回调验证】核对结果', '回调验证：仍未通过']) {
      hintNotes.push((await call('notes/save', { id: '', pid: '', date, time: '10:05', category: '其他', text })).json());
    }
    const hints = await list();
    const [hint] = hints.suggestions;
    expect(hint).toBeDefined();
    expect((await change(hints, { type: 'accept', ...hint, other: 'invalid' })).statusCode).toBe(400);
    expect((await change(hints, { type: 'reject', ...hint })).statusCode).toBe(200);
    expect((await change(hints, { type: 'accept', ...hint })).statusCode).toBe(400);
    store.db.close();
    store.open();
    expect((await list()).suggestions).toHaveLength(0);
    expect((await list()).items).toHaveLength(2);
    await change(await list(), { type: 'undo' });
    expect((await list()).suggestions).toHaveLength(1);
    await change(await list(), { type: 'accept', ...hint });
    const joined = await list();
    expect(joined.items).toHaveLength(1);
    await change(joined, { type: 'split', id: joined.items[0].id, key: hint.id });
    expect((await list()).suggestions).toHaveLength(0);
    for (const note of hintNotes) await call('notes/delete', { id: note.id });
    expect(readWork(store, store.config).feedback).toHaveLength(0);
    const n = (
      await call('notes/save', {
        id: '',
        pid: '',
        date,
        time: '09:00',
        text: '和后端确认限流',
        category: '协作',
      })
    ).json();
    let v = await list();
    expect(v.items).toHaveLength(1);
    const id = v.items[0].id;
    const pin = { type: 'pin', id, plan: '明天继续核对' };
    expect((await change(v, pin)).statusCode).toBe(200);
    expect((await change(v, pin)).statusCode).toBeGreaterThanOrEqual(400);
    v = await list();
    const kept = v.items[0].id;
    expect(
      (await change(v, { type: 'note', id: kept, text: '验证正常', pid: '' })).statusCode,
    ).toBe(200);
    v = await list();
    expect(v.items[0].facts).toHaveLength(2);
    expect(v.items[0].title).toBe(n.text);
    await change(v, { type: 'split', id: kept, key: `n:${n.id}` });
    const split = await list();
    expect(split.items).toHaveLength(2);
    const other = split.items.find(i => i.id !== kept)!.id;
    const merge = { type: 'merge', id: kept, other };
    await change(split, { type: 'pin', id: other, plan: '查'.repeat(300) });
    const full = await list();
    expect((await change(full, merge)).statusCode).toBe(400);
    expect((await list()).version).toBe(full.version);
    await change(full, { type: 'pin', id: other, plan: '检查日志' });
    await change(await list(), merge);
    expect((await list()).items[0].plan).toBe('明天继续核对 · 检查日志');
    await change(await list(), { type: 'undo' });
    expect((await list()).items).toHaveLength(2);
    await change(await list(), merge);
    expect((await list()).items).toHaveLength(1);
    await change(await list(), { type: 'rename', id: kept, title: '支付限流排查' });
    store.db.close();
    store.open();
    expect((await list()).items[0].title).toBe('支付限流排查');
    const data = stats(store, filter);
    const report = createReport(store, data, filter, '日报', '事项');
    expect(report.body).toContain('支付限流排查');
    expect(report.body.match(/验证正常/g)).toHaveLength(1);
    expect(report.body).not.toContain('明天继续核对');
    expect(createReport(store, data, filter, '日报', '数据').body).not.toContain('验证正常');
    expect(() => createReport(store, data, { ...filter, team: 'A' }, '日报', '事项')).toThrow();
    const earlier = day(Date.now() - 45 * 86400000, 'UTC');
    await call('notes/save', { ...n, date: earlier });
    const moved = (await list()).items[0];
    expect(moved.title).toBe('支付限流排查');
    expect(moved.facts.map(f => f.date)).toContain(earlier);
    expect(createReport(store, data, filter, '日报', '事项').body).not.toContain(n.text);
    await call('notes/delete', { id: n.id });
    expect((await list()).items[0].title).not.toContain('支付限流排查');
    expect(report.body).toContain('和后端确认限流');
    expect(readWork(store, store.config).previous).toBeNull();
    await call('notes/delete', { id: store.notes[0].id });
    await call('notes/save', { ...n, id: '', date: earlier });
    const longBreak = await list();
    expect(longBreak.items[0].facts[0].date).toBe(earlier);
    expect((await change(longBreak, { type: 'complete', id: longBreak.items[0].id })).statusCode).toBe(200);
    const completed = await list();
    expect(completed.lastFact?.date).toBe(earlier);
    expect(completed.items).toHaveLength(0);
    store.put('personal-work', 'local', { schema: 9 });
    expect(() => readWork(store, store.config)).toThrow();
  }
  finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('接续按含今天的七个不同活跃日收起，恢复保留计划且可撤销', () => {
  const store = new Store(mkdtempSync(join(tmpdir(), 'gp-aging-')));
  try {
    store.put('config', 'main', { ...store.config, zone: 'UTC' });
    const ago = (days: number) => day(Date.parse(date) - days * 86400000, 'UTC');
    function note(days: number) {
      const id = randomUUID();
      store.put('note', id, { id, date: ago(days), text: `核对${days}`, pid: '', category: '其他', time: '10:05' });
    }
    const board = () => readBoard(store, filter, stats);
    note(40);
    const first = board();
    const plan = '等待联调';
    applyWork(store, first.data, first.view.items, { type: 'pin', id: first.view.items[0].id, plan }, Date.parse(ago(39)));
    for (const days of [30, 18, 12, 9, 4, 1, 1])
      note(days);
    const pinned = () => board().view.items.find(i => i.pinned)!;
    expect(pinned().earlier).toBe(false);
    note(0);
    const old = pinned();
    expect(old.earlier).toBe(true);
    const before = board();
    applyWork(store, before.data, before.view.items, { type: 'pin', id: old.id, plan: old.plan }, Date.now());
    expect(pinned()).toMatchObject({ earlier: false, plan, facts: old.facts, finished: 0 });
    const after = board();
    applyWork(store, after.data, after.view.items, { type: 'undo' }, Date.now());
    expect(pinned()).toEqual(old);
  }
  finally {
    store.db.close();
    rmSync(store.dir, { recursive: true, force: true });
  }
});

it('无编号超过七个活跃日不串联，已完成不自动重开，旧接续有新进展排到前面', () => {
  const earlier = '2024-01-01';
  const active = Array.from({ length: 7 }, (_, i) => `2024-01-0${i + 2}`);
  const a = { ...row('a', '1', '支付回调验证'), date: earlier };
  const b = { ...row('a', '2', a.subject), date: '2024-01-09' };
  const saved: SavedWork = {
    id: 'old',
    title: '之前的目标',
    refs: [{ date: earlier, pid: 'a', key: 'c:a:1' }],
    pinned: Date.parse(earlier),
    finished: 0,
    plan: '',
  };
  const other = {
    ...saved,
    id: 'other',
    pinned: Date.parse('2024-01-05'),
    refs: [{ date: earlier, pid: 'a', key: 'c:a:3' }],
  };
  const results = organizeWork([a, b], [], [saved], 'UTC', active);
  expect(results).toHaveLength(2);
  expect(results.find(i => i.id === 'old')?.earlier).toBe(true);
  const keyed = [
    { ...a, subject: 'PAY-42 旧工作' },
    { ...b, subject: 'PAY-42 新进展' },
  ];
  const grouped = organizeWork(
    [...keyed, { ...a, hash: '3', subject: '文档' }],
    [],
    [saved, other],
    'UTC',
    active,
  );
  expect(grouped[0].id).toBe('old');
  expect(grouped[0].facts).toHaveLength(2);
  expect(
    organizeWork(keyed, [], [{ ...saved, pinned: 0, finished: 1 }], 'UTC', active),
  ).toHaveLength(2);
});
it('缩小范围后隐藏跨项目手动标题和计划，拆分来源不再误合', () => {
  const a = row('a', '1', 'PAY-42 回调');
  const b = row('b', '2', 'PAY-42 重试');
  const space = new Map([
    ['a', 'shop'],
    ['b', 'shop'],
  ]);
  const refs = [a, b].map(r => ({ key: `c:${r.pid}:${r.hash}`, pid: r.pid, date }));
  const saved: SavedWork = {
    id: 'both',
    refs,
    title: '跨项目混合名称',
    plan: '另一个项目的下一步',
    pinned: 1,
    finished: 0,
  };
  const partial = organizeWork([a], [], [saved], 'UTC', [], space)[0];
  expect(partial.incomplete).toBe(true);
  expect(partial.title).not.toContain('混合');
  expect(partial.plan).toBe('');
  const split = refs.map((r, index) => ({ ...saved, id: String(index), refs: [r] }));
  expect(organizeWork([a, b], [], split, 'UTC', [], space)).toHaveLength(2);
});

it('隔离双项目：跨周仅按确认空间接续，原始统计不变，范围收窄或切换本人不泄露', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-work-git-'));
  const store = new Store(dir);
  store.put('config', 'main', { ...store.config, zone: 'UTC', me: 'a@a.com' });
  const { app } = await buildApplication(store, 47839, join(dir, 'web'));
  try {
    const call = (path: string, payload: object) =>
      app.inject({
        method: 'POST',
        url: `/api/work/${path}`,
        headers: { 'host': '127.0.0.1:47839', 'x-gitpulse': '1' },
        payload,
      });
    const mine = { ...filter, people: ['a@a.com'] };
    const list = async (f = mine) => {
      const res = await call('list', f);
      expect(res.statusCode, res.body).toBe(200);
      return res.json<WorkView>();
    };
    const seed = (id: string, days: number, subject: string) => {
      const project = projectSchema.parse({
        id,
        name: id,
        path: id,
        branch: 'main',
        latest: '',
        remote: '',
        common: '',
        refs: ['main'],
        signature: 'test',
        issueSpace: 'checkout',
      });
      const commit = {
        ...row(id, id.repeat(40), subject),
        ts: Date.parse(date) / 1000 - days * 86400 + 60,
      };
      store.saveBatch(id, [commit]);
      store.activate(id, new Set([commit.hash]), project);
    };
    seed('a', 45, 'PAY-42 服务端校验');
    let view = await list();
    expect(view.items[0].facts[0].text).toContain('服务端');
    const rename = await call('change', {
      version: view.version,
      filter: mine,
      action: { type: 'rename', id: view.items[0].id, title: '服务端内部标题' },
    });
    expect(rename.statusCode, rename.body).toBe(200);
    seed('c', 3, '无关工作');
    seed('b', 0, 'PAY-42 前端重试');
    view = await list();
    const linked = view.items.find(i => i.title === '服务端内部标题');
    expect(linked?.facts).toHaveLength(2);
    const partial = await list({ ...mine, ids: ['b'] });
    expect(JSON.stringify(partial)).not.toContain('服务端');
    const data = stats(store, mine);
    expect(data.metrics.count).toBe(1);
    const report = createReport(store, data, mine, '日报', '事项', '', stats);
    expect(report.body).not.toContain('服务端');
    expect(report.body).toContain('前端重试');
    seed('e', 0, 'fix(web): 核对支付状态');
    seed('f', 0, 'feat(web): 显示到账时间');
    const compact = createReport(store, stats(store, mine), mine, '日报', '事项', '', stats);
    expect(compact.body.match(/核对支付状态/g)).toHaveLength(1);
    expect(compact.body.match(/显示到账时间/g)).toHaveLength(1);
    expect(compact.body).toContain('## 工作进展');
    expect(compact.body).toContain('- e · fix(web): 核对支付状态');
    const only = { ...mine, ids: ['e'] };
    const singleProject = createReport(store, stats(store, only), only, '日报', '事项', '', stats);
    expect(singleProject.body).toContain('## 工作进展 · e');
    expect(singleProject.body).toContain('- fix(web): 核对支付状态');
    expect(singleProject.body).not.toContain('到账时间');
    seed('d', 0, 'CASE-28 客户端');
    const d = (await list()).items.find(i => i.facts.some(f => f.pid === 'd'))!;
    const before = await list();
    const [e, f] = ['e', 'f'].map(pid => before.items.find(i => i.facts.some(fact => fact.pid === pid))!.id);
    const batch = (other: string[], title = '支付核对') => call('change', {
      filter: mine,
      version: before.version,
      action: { type: 'merge', id: d.id, other, title },
    });
    for (const ids of [[], [e, e], [e, d.id], [e, 'missing']])
      expect((await batch(ids)).statusCode).toBe(400);
    expect((await batch([e, f], '名'.repeat(121))).statusCode).toBe(400);
    expect((await list()).version).toBe(before.version);
    expect((await batch([e, f])).statusCode).toBe(200);
    expect((await batch([e, f])).statusCode).toBe(400);
    const combined = await list();
    expect(combined.items.find(i => i.title === '支付核对')?.facts).toHaveLength(3);
    const daily = createReport(store, stats(store, mine), mine, '日报', '事项', '', stats);
    expect(daily.body).toContain('支付核对');
    expect(daily.metrics.count).toBe(4);
    expect(createReport(store, stats(store, only), only, '日报', '事项', '', stats).body).not.toContain('支付核对');
    expect((await call('change', { filter: mine, version: combined.version, action: { type: 'undo' } })).statusCode).toBe(200);
    expect((await list()).items).toEqual(before.items);
    const merge = await call('change', {
      filter: mine,
      version: (await list()).version,
      action: { type: 'merge', id: linked!.id, other: d.id },
    });
    expect(merge.statusCode, merge.body).toBe(200);
    const joined = createReport(store, stats(store, mine), mine, '日报', '事项', '', stats);
    expect(joined.body.match(/^## /gm)).toHaveLength(3);
    expect(joined.body).not.toContain('服务端');
    const latest = await list();
    const single = latest.items.find(i => i.facts[0].pid === 'e')!;
    const named = await call('change', {
      filter: mine,
      version: latest.version,
      action: { type: 'rename', id: single.id, title: '支付状态' },
    });
    expect(named.statusCode).toBe(200);
    const edited = createReport(store, stats(store, mine), mine, '日报', '事项', '', stats);
    expect(edited.body).toContain('## 支付状态');
    expect(edited.body).toContain('fix(web): 核对支付状态');
    store.put('config', 'main', { ...store.config, me: 'b@b.com' });
    expect((await call('list', mine)).statusCode).toBeGreaterThanOrEqual(400);
  }
  finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('增量只合写新增动作，改名使旧预览过期，原稿同题可核对，风险与拆分保持独立', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-increment-'));
  const store = new Store(dir);
  try {
    store.put('config', 'main', { ...store.config, zone: 'UTC' });
    const material = (...subjects: string[]) => {
      const data = stats(store, filter);
      data.rows = subjects.map((subject, i) => ({ ...row('web', String(i), subject), ts: 60 * (i + 1) }));
      data.metrics.count = subjects.length;
      return data;
    };
    const reversed = material('回滚支付接口');
    reversed.rows[0].ts = 120;
    const before = createReport(store, reversed, filter, '日报', '事项');
    store.put('report', before.id, before);
    const delayed = material('回滚支付接口', '修复支付接口参数', '修复支付接口参数');
    delayed.rows[0].ts = 120;
    delayed.rows[1].ts = 60;
    const delayedPreview = dailyUpdate(store, before, () => delayed);
    expect(delayedPreview.text.match(/修复支付接口参数/g)).toHaveLength(2);
    delayed.rows[1].files[0].path = 'src/other.ts';
    expect(dailyUpdate(store, before, () => delayed).text.match(/修复支付接口参数/g)).toHaveLength(2);
    const source = ['修复登录样式', '尝试更新待验证'];
    const base = createReport(store, material(...source), filter, '日报', '提交');
    store.put('report', base.id, base);
    const data = material(...source, ...source, '新增订单退款接口', '补充订单退款超时校验');
    const preview = () => dailyUpdate(store, base, () => data);
    const initial = preview();
    expect(initial).toMatchObject({ commits: 4, repeated: ['web · 修复登录样式'] });
    expect(initial.text).toContain('订单退款 · 新增接口、补充超时校验');
    expect(initial.text).toContain('尝试更新待验证');
    const sameMinute = material(...source, '补充订单退款超时校验', '新增订单退款接口');
    sameMinute.rows[2].ts = 205;
    sameMinute.rows[3].ts = 201;
    expect(dailyUpdate(store, base, () => sameMinute).text).toContain('订单退款 · 新增接口、补充超时校验');
    expect(initial.text).not.toContain('修复登录样式');
    const book = readWork(store, store.config);
    const refs = data.rows.slice(4).map(r => ({ pid: r.pid, date, key: `c:${r.pid}:${r.hash}` }));
    const item = { id: randomUUID(), title: '售后退款', refs, pinned: 0, finished: 0, plan: '' };
    store.put('personal-work', book.owner, { ...book, items: [item] });
    expect(preview().text).toContain('售后退款 · 新增订单退款接口、补充订单退款超时校验');
    expect(() => dailyUpdate(store, base, () => data, initial)).toThrow('重新核对');
    store.put('personal-work', book.owner, { ...book, items: refs.map(r => ({ ...item, title: '', id: randomUUID(), refs: [r] })) });
    expect(preview().text).not.toContain('、');
    const edited = { ...base, body: base.body.replace('修复登录样式', '用户已改写') };
    expect(dailyUpdate(store, edited, () => data).text).toContain('修复登录样式');
    const modules = material(...source, 'feat(cart): 购物车展示多种币种', 'feat(cart): 购物车支持切换门店');
    store.put('personal-work', book.owner, book);
    expect(dailyUpdate(store, base, () => modules).text).toContain('、');
    const vote = { pid: 'web', accepted: false, id: 'c:web:2', other: 'c:web:3' };
    store.put('personal-work', book.owner, { ...book, feedback: [vote] });
    expect(dailyUpdate(store, base, () => modules).text).not.toContain('、');
    store.put('personal-work', book.owner, book);
    const duplicate = createReport(store, material('feat(cart): 购物车展示多种币种'), filter, '日报', '提交');
    store.put('report', duplicate.id, duplicate);
    expect(dailyUpdate(store, duplicate, () => material('feat(cart): 购物车展示多种币种')).status).toBe('unchanged');
    const similar = material('feat(cart): 购物车展示多种币种', 'feat(cart): 购物车展示多种币种', 'feat(cart): 购物车支持切换门店');
    similar.rows[1].files[0].path = 'src/other.ts';
    const checked = dailyUpdate(store, duplicate, () => similar);
    expect(checked.repeated).toHaveLength(1);
    expect(checked.text).not.toContain('展示多种币种');
    expect(checked.text).toContain('切换门店');
  }
  finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('补入后简洁摘录按真实正文起点定位，不删除仅出现在标签里的人工标题', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-brief-'));
  const store = new Store(dir);
  try {
    store.put('config', 'main', { ...store.config, zone: 'UTC' });
    const data = stats(store, filter);
    const base = createReport(store, data, filter, '日报', '事项');
    base.body += '\n\n\n\n> 手写功能（app） · 说明（2 次提交）';
    store.put('report', base.id, base);
    const book = readWork(store, store.config);
    const ref = { key: 'c:web:1', date, pid: 'web' };
    const item = { id: randomUUID(), title: 'app', refs: [ref], pinned: 0, finished: 0, plan: '' };
    store.put('personal-work', book.owner, { ...book, items: [item] });
    data.rows = [row('web', '1', 'feat(app): 订单列表增加导出'), row('web', '2', 'feat(app): 用户列表增加筛选')];
    const preview = dailyUpdate(store, base, () => data);
    const next = dailyUpdate(store, base, () => data, preview);
    const summary = store.reportSummaries().find(r => r.id === next.id)!;
    const brief = conciseProgress(summary);
    expect(brief).toContain('web · 功能（app） · 订单列表增加导出');
    expect(brief).toContain('web · 用户列表增加筛选');
    expect(brief).toContain('> 手写功能（app） · 说明（2 次提交）');
    data.rows.push(row('web', '3', 'feat(app): 活动列表增加导出'));
    const update = dailyUpdate(store, next, () => data);
    const modified = dailyUpdate(store, next, () => data, { ...update, text: `${update.text}人工修改` });
    const final = conciseProgress(store.reportSummaries().find(r => r.id === modified.id)!);
    expect(final).toContain('功能（app） · 活动列表增加导出人工修改');
    expect(final).toContain('web · 用户列表增加筛选');
  }
  finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
