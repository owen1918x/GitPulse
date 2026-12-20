import type { Config } from './config';
import type { Row } from './project';
import type { Note } from './state';
import type { Filter } from './statistics';
import { formatInTimeZone } from 'date-fns-tz';
import { z } from 'zod';

export function workCommitKey(row: Pick<Row, 'pid' | 'hash'>) {
  return `c:${row.pid}:${row.hash}`;
}
export function workOwner(c: Config) {
  return c.meId ? `id:${c.meId}` : c.me ? `name:${c.me}` : 'local';
}
export function personalDay(f: Filter, c: Config, noProjects: boolean) {
  if (f.team || f.from !== f.to)
    return false;
  const mine = c.meId ? `id:${c.meId}` : c.me;
  return mine ? f.people.length === 1 && f.people[0] === mine : noProjects && !f.people.length;
}

const reference = z.object({
  key: z.string(),
  pid: z.string(),
  date: z.iso.date(),
  issue: z.string().optional(),
});
export const savedWork = z.object({
  id: z.uuid(),
  refs: z.array(reference).min(1),
  titleSource: z.string().optional(),
  title: z.string(),
  finished: z.number(),
  pinned: z.number(),
  plan: z.string(),
});
export type SavedWork = z.infer<typeof savedWork>;
export interface WorkFact extends z.infer<typeof reference> {
  text: string
  time: string
  hash: string
}
export interface WorkItem extends Omit<SavedWork, 'refs'> {
  named?: boolean
  incomplete?: boolean
  facts: WorkFact[]
  reason: string
  earlier: boolean
}
export interface WorkInput {
  index: number
  project: string
  kind: '提交' | '记录'
  text: string
}
export interface WorkProposal {
  sources: number[]
  title: string
  reason: string
}
export interface WorkPreview {
  target: string
  inputs: WorkInput[]
  localTitles: string[]
  token: string
}
export interface WorkProposalSet {
  proposals: WorkProposal[]
  token: string
}
export interface WorkSuggestion {
  id: string
  other: string
  reason: string
}
export const workFeedback = z.object({
  id: z.string(),
  other: z.string(),
  pid: z.string(),
  accepted: z.boolean(),
  module: z.string().optional(),
});
export type WorkFeedback = z.infer<typeof workFeedback>;
export interface WorkView {
  suggestions: WorkSuggestion[]
  hasRanking: boolean
  lastFact?: WorkFact
  items: WorkItem[]
  version: string
  canReopen: boolean
  editable: boolean
  canUndo: boolean
}
export const workPlanLimit = 300;
export const workMergeLimit = 50;
export function retainedWorkTitle(items: (WorkItem | SavedWork)[]) {
  return items.find(i => 'facts' in i ? i.named : !!i.title)?.title ?? '';
}
export function mergedPlan(items: { plan: string }[]) {
  return [...new Set(items.map(i => i.plan).filter(Boolean))].join(' · ');
}
export const workAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('rename'), id: z.string(), title: z.string().trim().min(1).max(120) }),
  z.object({ type: z.literal('pin'), id: z.string(), plan: z.string().trim().max(workPlanLimit) }),
  z.object({ type: z.enum(['unpin', 'complete', 'reopen']), id: z.string() }),
  z.object({ type: z.enum(['accept', 'reject']), id: z.string(), other: z.string() }),
  z.object({ type: z.literal('resetRanking') }),
  z.object({
    type: z.literal('merge'),
    id: z.string().min(1),
    other: z.union([z.string().min(1), z.array(z.string().min(1)).min(1).max(workMergeLimit)]),
    title: z.string().trim().min(1).max(120).optional(),
  }),
  z.object({ type: z.literal('split'), id: z.string(), key: z.string() }),
  z.object({
    type: z.literal('note'),
    id: z.string(),
    text: z.string().trim().min(1).max(10000),
    pid: z.string(),
  }),
  z.object({ type: z.literal('undo') }),
]);
export type WorkAction = z.infer<typeof workAction>;

const prefix
  = /^(?:feat|fix|perf|docs|refactor|chore|style|test|build|ci)(?:\([^)]*\))?!?\s*[:：]\s*/i;
const ticket = /\b[A-Z][A-Z0-9]{1,14}-[1-9]\d*\b/g;
const commonPath = /(?:^|\/)(?:shared|common|utils|vendor|dist|generated|index\.|(?:[^/]*[-.])?lock(?:\.|$)|[^/]*\.generated\.|(?:readme|changelog)(?:\.|$))/i;
const generic
  = /^(?:fix(?: bugs?)?|update(?: code)?|wip|修改代码|修改问题|修复问题|优化代码|修改|调整|优化|修复|同步修改|临时修改|bugfix|改动)?[.!。]*$/i;
export function commitDescription(subject: string) {
  return subject.replace(prefix, '').trim();
}
export function briefCommit(subject: string) {
  return generic.test(subject.trim());
}
export function workIssue(text: string) {
  const ids = [...new Set(text.match(ticket))];
  return ids.length === 1 ? ids[0] : undefined;
}
export function issueGroup(pid: string, issue: string, space?: string) {
  return JSON.stringify([space ? 'space' : 'pid', space || pid, issue]);
}
function commitScope(subject: string) {
  return subject.match(prefix)?.[0].match(/\(([^)]+)\)/)?.[1] ?? '';
}
// Weaker evidence is for review only. It never participates in automatic grouping.
export function suggestionTopic(text: string) {
  if (text.match(ticket))
    return '';
  const goal = commitDescription(text.split('\n')[0]).replace(/[。.!！]+$/, '');
  const explicit = workTopic(goal, commitScope(text));
  if (explicit)
    return explicit;
  const object = actionObject(goal.replace(/^(?:核对|排查|联调|检查|确认)/, '验证'));
  if (object)
    return object;
  const label = goal.match(/^([\u4E00-\u9FFF]{4,12})[，,、-]\s*\S/)?.[1];
  return validTopic(label);
}
export function evidenceFiles(row: Row) {
  return row.files.map(f => f.path).filter(path => !commonPath.test(path));
}
function describe(row: Row, space?: string) {
  const ids = [...new Set(row.subject.match(ticket))];
  const text = commitDescription(row.subject);
  const [id] = ids;
  const clean = (ids.length === 1
    ? text.replaceAll(`[${id}]`, '').replaceAll(`【${id}】`, '').replaceAll(`(${id})`, '').replace(ticket, '')
    : text)
    .replace(/^[\s:：-]+/, '')
    .trim();
  const path = row.files.length === 1 ? row.files[0].path : '';
  const module = path
    .split('/')
    .pop()
    ?.replace(/\.[^.]+$/, '');
  const goal = clean.replace(/[。.!！]+$/, '').trim();
  const vague = generic.test(goal);
  const scope = commitScope(row.subject);
  const title = vague ? (module ? `${module} 调整` : '多处改动') : clean;
  const specific
    = goal.length >= 5
      && !vague
      && path
      && !commonPath.test(path);
  // Every member must match this key directly. A shared file cannot bridge two goals.
  const group
    = ids.length === 1
      ? issueGroup(row.pid, ids[0], space)
      : !ids.length && specific
          ? JSON.stringify([row.pid, scope, goal, path])
          : '';
  const topic = ids.length || vague ? '' : workTopic(goal, scope);
  return {
    title: (ids.length === 1 ? `${ids[0]} · ` : '') + title,
    group,
    topic,
    objective: ids.length || vague || topic ? '' : actionObject(goal),
    scope,
    reason: ids.length === 1 ? '同一工单空间与完整编号' : '同一项目、具体目标和文件',
  };
}
// Require an action and an explicit object boundary. Never join arbitrary substrings.
function actionParts(goal: string) {
  return goal.match(/^(修复|修正|完善|优化|实现|调整|新增|重构|补充|验证|测试|回滚|恢复|接入|支持)([\u4E00-\u9FFF]{4,12}?)(?=接口|校验|超时|布局|样式|搜索|选择|弹窗|表单|目录|导航|参数|文案|逻辑|流程|功能|异常|页面|状态|失败|成功|问题|，|。|$)/);
}
function actionObject(goal: string) {
  const object = actionParts(goal)?.[2] ?? '';
  if (generic.test(object) || /^(?:部分|若干|相关|其他|公共|通用|临时|日常|页面|系统|代码|项目|版本|前端|后台|当前|默认|所有|统一|不同)|(?:问题|异常|样式|配置|处理|更新|修改|优化|维护|调整|修复)$/.test(object))
    return '';
  return object;
}

const setback = /回滚|撤销|失败|暂缓|未|不通过|没能|没复现/;
export function uncertainProgress(text: string) {
  return setback.test(text) || /尝试|计划|待验证|待确认|待复核|待测试|待联调|待排查|待处理|待验收|待解决|待修复|待上线|无法|不能|不可|不支持|不允许|暂无|暂时|临时|尚需|需验证|不生效|无效|受阻|[?？]|\b(?:revert|rollback|wip|failed|pending|todo)\b/i.test(text);
}

// Keep unfamiliar prefixes, breaking changes and uncertainty verbatim.
export function businessProgress(subject: string) {
  const marker = subject.match(prefix)?.[0];
  if (!marker || marker.includes('!') || uncertainProgress(subject))
    return subject;
  const text = subject.slice(marker.length).trim();
  const type = marker.split(/[(:：\s]/)[0].toLowerCase();
  const scope = commitScope(subject);
  const category = type === 'docs' ? '文档' : type === 'chore' ? '维护' : type === 'build' ? '构建' : '';
  if (category && /^(?:记录|补充|更新|升级|整理|完善|修订|同步|添加|调整|移除|回写).+/.test(text))
    return `${category}${scope ? `（${scope}）` : ''} · ${text}`;
  const redundant = (type === 'feat' && /^(?:新增|增加|支持|实现|接入|完善|添加)/.test(text))
    || (type === 'fix' && /^(?:修复|修正|解决|修补)/.test(text))
    || (type === 'refactor' && text.startsWith('重构'))
    || (type === 'test' && text.startsWith('测试'));
  if (!redundant)
    return subject;
  return scope ? `${text}（${scope}）` : text;
}

// Only omit an object already printed as the heading. Keep qualifiers and scope.
function omitRepeatedObject(facts: WorkFact[], title: string) {
  const actions: string[] = [];
  const scopes = new Set(facts.map(f => commitScope(f.text)));
  const mixed = scopes.size > 1;
  if (mixed && [...scopes].filter(Boolean).length > 1)
    return;
  for (const fact of facts) {
    const scope = commitScope(fact.text);
    if (uncertainProgress(fact.text) || (prefix.test(fact.text) && businessProgress(fact.text) === fact.text))
      return;
    const goal = fact.text.replace(prefix, '').trim();
    const match = actionParts(goal);
    if (!match || match[2] !== title || /[，。；、,;]/.test(goal) || /^(?:docs|build|chore)\b/i.test(fact.text))
      return;
    const rest = goal.slice(match[0].length);
    if (!rest)
      return;
    actions.push(match[1] + rest + (mixed && scope ? `（${scope}）` : ''));
  }
  if (new Set(actions).size !== actions.length || actions.join('、').length > 96)
    return;
  const [scope] = scopes;
  return (!mixed && scope ? `${scope} · ` : '') + actions.join('、');
}

// Only a confirmed heading allows combining actions without a matching object.
// Keep project boundaries, original sequence and the timestamps of notes.
export function workActions(facts: WorkFact[], title: string, mode: 'automatic' | 'named' = 'automatic') {
  if (facts.length < 2 || facts.length > 4 || facts.some(f => !f.hash || f.pid !== facts[0].pid))
    return;
  const compact = omitRepeatedObject(facts, title);
  if (compact || mode === 'automatic')
    return compact;
  const texts = facts.map(f => businessProgress(f.text));
  if (texts.some(text => !/^(?:修改|调整|联调|核对|排查|修复|修正|优化|完善|补充|新增|支持|接入).+/.test(text)
    || uncertainProgress(text) || /[，。；、,;]/.test(text))) {
    return;
  }
  const line = texts.join('、');
  return line.length <= 96 && new Set(texts).size === texts.length ? line : undefined;
}

// Explicit subject labels are stronger than a shared word in free text.
function workTopic(goal: string, scope: string) {
  const label = goal.match(/^(?:【([^】]+)】|\[([^\]]+)\]|([^:：]+)[:：])\s*\S/);
  const topic = label
    ? (label[1] || label[2] || label[3]).trim()
    : scope ? goal.match(/^(?:支持|新增|修复|完善)?([\u4E00-\u9FFF]{4,10}?)(?:的|按).+/)?.[1] : '';
  return validTopic(topic);
}
function validTopic(topic?: string) {
  if (!topic || topic.length < 4 || topic.length > 32 || generic.test(topic)
    || /^(?:功能|代码|问题|页面|样式|日常|版本|系统|常规|其他|临时)(?:更新|优化|调整|修复|修改|维护|改动)$/.test(topic)
    || /^(?:docs|test|build|chore|style|refactor|feature|release|maintenance|frontend|backend|misc|other|changes?)$/i.test(topic)) {
    return '';
  }
  return topic;
}

interface TopicSource {
  key: string
  row: Row
}
function linkTopics(
  buckets: Map<string, TopicSource[]>,
  descriptions: Map<string, ReturnType<typeof describe>>,
) {
  if (!buckets.size)
    return;
  const counts = new Map<string, number>();
  for (const { group } of descriptions.values()) {
    if (group)
      counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  for (const [bucket, sources] of buckets) {
    if (sources.length < 2 || sources.length > 4)
      continue;
    const infos = sources.map(s => descriptions.get(s.key)!);
    const { topic, objective } = infos[0];
    if (!objective && sources.length !== 2)
      continue;
    if (new Set(infos.map(i => i.scope).filter(Boolean)).size > 1)
      continue;
    const times = sources.map(s => s.row.ts);
    if (Math.max(...times) - Math.min(...times) > 3 * 3600)
      continue;
    if (infos.some(info => (counts.get(info.group) ?? 0) > 1))
      continue;
    const paths = new Set(evidenceFiles(sources[0].row));
    for (const { row } of sources.slice(1)) {
      const files = new Set(row.files.map(f => f.path));
      for (const path of paths) {
        if (!files.has(path))
          paths.delete(path);
      }
    }
    if (!paths.size)
      continue;
    for (const info of infos) {
      info.group = bucket;
      info.reason = `同日同项目、相同文件与「${topic || objective}」`;
    }
  }
}
export function organizeWork(
  rows: Row[],
  notes: Note[],
  decisions: SavedWork[] | { items: SavedWork[], feedback: WorkFeedback[] },
  zone: string,
  activeDates: string[] = [],
  spaces = new Map<string, string>(),
): WorkItem[] {
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const { items: saved, feedback } = Array.isArray(decisions) ? { items: decisions, feedback: [] } : decisions;
  const byKey = new Map(saved.flatMap(item => item.refs.map(r => [r.key, item] as const)));
  const groups = new Map<string, WorkItem>();
  const labels = new Map<string, string>();
  const recent = [...new Set(activeDates)].sort().slice(-7);
  const anchors = new Map<string, SavedWork | null>();
  const topics = new Map<string, TopicSource[]>();
  const descriptions = new Map<string, ReturnType<typeof describe>>();
  for (const row of rows) {
    if (row.reason)
      continue;
    const key = workCommitKey(row);
    if (descriptions.has(key))
      continue;
    const info = describe(row, spaces.get(row.pid));
    const inRecentWindow = recent.length < 7 || row.date >= recent[0];
    if (!inRecentWindow && !row.subject.match(ticket))
      info.group = '';
    descriptions.set(key, info);
    const item = byKey.get(key);
    if (!item && (info.topic || info.objective) && inRecentWindow) {
      const bucket = info.topic
        ? JSON.stringify(['topic', row.pid, row.date, info.scope, info.topic])
        : JSON.stringify(['object', row.pid, row.date, info.objective]);
      const sources = topics.get(bucket) ?? [];
      sources.push({ key, row });
      topics.set(bucket, sources);
    }
    if (!item || !info.group)
      continue;
    const conflict = anchors.has(info.group) && anchors.get(info.group) !== item;
    anchors.set(info.group, conflict || item.finished ? null : item);
  }
  linkTopics(topics, descriptions);
  // Recomputing dates or file evidence can turn a previously declined suggestion into
  // an automatic match. Resolve both endpoints before grouping, independent of row order.
  function destination(source: string, independent = false) {
    const group = independent ? '' : descriptions.get(source)?.group || '';
    const item = byKey.get(source) || anchors.get(group);
    return { item, key: item?.id || group || source };
  }
  const separate = new Set<string>();
  for (const vote of feedback) {
    if (vote.accepted)
      continue;
    if (destination(vote.id).key === destination(vote.other).key) {
      separate.add(vote.id);
      separate.add(vote.other);
    }
  }
  // Matching looks back seven prior days. Pin aging also counts today's visible facts.
  const activity = new Set(recent);
  const seen = new Set<string>();
  const add = (fact: WorkFact, title: string, reason = '') => {
    if (seen.has(fact.key))
      return;
    seen.add(fact.key);
    activity.add(fact.date);
    labels.set(fact.key, title.slice(0, 120));
    const { item, key } = destination(fact.key, separate.has(fact.key));
    let current = groups.get(key);
    if (!current) {
      current = {
        id: item?.id || fact.key,
        title: title.slice(0, 120),
        titleSource: fact.key,
        facts: [],
        reason: item ? '已保留的关联' : '独立来源',
        finished: item?.finished || 0,
        pinned: item?.pinned || 0,
        plan: '',
        earlier: false,
      };
      groups.set(key, current);
    }
    else if (!item) {
      current.reason = reason;
    }
    current.facts.push(fact);
  };
  for (const row of rows) {
    if (row.reason)
      continue;
    const key = workCommitKey(row);
    const { title, reason } = descriptions.get(key)!;
    add(
      {
        key,
        pid: row.pid,
        hash: row.hash,
        issue: workIssue(row.subject),
        date: row.date,
        time: clock.format(row.ts * 1000),
        text: row.subject,
      },
      title,
      reason,
    );
  }
  for (const n of notes) {
    add(
      { key: `n:${n.id}`, pid: n.pid, hash: '', date: n.date, time: n.time, text: n.text },
      n.text.split('\n')[0],
    );
  }
  // Notes arrive newest first by SQLite rowid. Keep that order for equal minute timestamps.
  const result = [...groups.values()];
  const seventh = [...activity].sort().at(-7);
  const ranks = new Map<WorkItem, string>();
  for (const view of result) {
    view.facts.sort(
      (a, b) =>
        (b.date + b.time).localeCompare(a.date + a.time) || Number(!!a.hash) - Number(!!b.hash),
    );
    const item = view.facts.map(f => byKey.get(f.key)).find(Boolean);
    const sources = item && new Map(view.facts.map(f => [f.key, f.pid]));
    if (item && item.refs.every(r => sources?.get(r.key) === r.pid)) {
      if (item.titleSource && view.facts.some(f => f.key === item.titleSource))
        view.titleSource = item.titleSource;
      if (item.title)
        view.named = true;
      view.title = item.title || labels.get(view.titleSource!) || view.title;
      view.plan = item.plan;
    }
    else if (item) {
      view.incomplete = true;
    }
    if (!item?.title && view.facts.length > 1) {
      // New matches must not rename a retained item.
      const basis = view.facts.filter(f => f.hash && (!item || byKey.get(f.key) === item));
      const targets = basis.map(f => descriptions.get(f.key)?.objective);
      if (targets.length > 1 && targets[0] && targets.every(target => target === targets[0])
        && new Set(basis.map(f => f.text)).size > 1) {
        const qualified = basis.find(f => setback.test(f.text)) ?? basis.find(f => uncertainProgress(f.text));
        view.title = qualified ? labels.get(qualified.key)! : targets[0];
      }
    }
    const latest = view.facts[0];
    // A past result is not the status of a new day. Use a shared topic only
    // for explicitly retained sources, never for a new automatic match.
    if (item && !item.title && !view.incomplete && view.facts.some(f => f.date !== latest.date)) {
      const topic = suggestionTopic(latest.text);
      if (topic && view.facts.every(f => byKey.get(f.key) === item && f.pid === latest.pid && suggestionTopic(f.text) === topic))
        view.title = topic;
    }
    const last = latest.date + latest.time;
    const pin = view.pinned ? formatInTimeZone(view.pinned, zone, 'yyyy-MM-ddHH:mm') : '';
    if (pin && seventh)
      view.earlier = seventh > pin.slice(0, 10) && seventh > latest.date;
    ranks.set(view, pin > last ? pin : last);
  }
  return result.sort(
    (a, b) =>
      Number(a.earlier) - Number(b.earlier)
      || ranks.get(b)!.localeCompare(ranks.get(a)!)
      || b.pinned - a.pinned
      || (b.facts[0].date + b.facts[0].time).localeCompare(a.facts[0].date + a.facts[0].time),
  );
}
