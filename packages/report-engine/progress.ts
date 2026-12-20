import type { Store } from '@gitpulse/database';
import type { Filter, ProgressOmission, Stats, WorkFact, WorkItem } from '@gitpulse/shared';
import type { WorkReader } from './workday';
import { readWork } from '@gitpulse/database/work-items';
import { briefCommit, businessProgress, commitDescription, organizeWork, suggestionTopic, uncertainProgress, workActions, workCommitKey } from '@gitpulse/shared';
import { selectNotes } from './notes';
import { readBoard } from './workday';

const categories: Record<string, string> = {
  feat: '功能',
  fix: '修复',
  docs: '文档',
  refactor: '重构',
  test: '测试',
  perf: '性能',
  build: '构建',
  chore: '维护',
};

function classifiedAction(text: string) {
  const match = text.match(/^(feat|fix|docs|refactor|test|perf|build|chore|文档)(?:\(([\w.\-\u4E00-\u9FFF]{1,32})\))?[:：]\s*(\S.*)$/);
  if (!match || !/[\u4E00-\u9FFF]/.test(match[3]) || uncertainProgress(text)
    || /^(?:核对|确认|排查|尝试|调研|验证|评估|分析|检查|待|计划|探讨)/.test(match[3])) {
    return;
  }
  const [, marker, scope, action] = match;
  return { type: marker === '文档' ? 'docs' : marker, scope, action };
}

export interface ProgressText {
  text: string
  omitPrefix?: string
  omitSuffix?: string
  displayedCommit?: string
}

// Preserve the commit type as a category, not an invented completion verb.
function describeCommit(subject: string): ProgressText {
  const simple = businessProgress(subject);
  if (simple !== subject)
    return { text: simple };
  const parts = classifiedAction(subject);
  if (!parts)
    return { text: subject };
  const { scope, action, type } = parts;
  const prefix = `${categories[type]}${scope ? `（${scope}）` : ''} · `;
  // Keep meaningful module names and categories such as documentation and tests.
  const generic = type === 'feat' && (!scope || scope === 'app');
  return { text: prefix + action, omitPrefix: generic ? prefix : undefined };
}

export function reportText(text: string) {
  return describeCommit(text).text;
}

interface ProgressFact extends WorkFact {
  category?: string
  separate?: boolean
  timed?: boolean
}

// Local imports may also have a custom plain-text label.
const noteLabel = /^[\p{L}\p{N}][\p{L}\p{N} /+-]*$/u;

export function noteLine({ text, category }: ProgressFact, title = '') {
  // Keep user text intact. Only add context from explicit, non-default categories.
  const start = text.trimStart();
  const labeled = category && category !== '开发' && category !== '其他'
    && noteLabel.test(category) && category !== title
    && ![category, `【${category}】`, `[${category}]`].some(label => start.startsWith(label));
  return (labeled ? `${category} · ` : '') + text.replace(/\r?\n/g, '\n  ');
}

function topicLabels(topic: string) {
  return [`【${topic}】`, `[${topic}]`, `${topic}:`, `${topic}：`];
}

function explicitTopic(text: string) {
  const topic = suggestionTopic(text);
  if (!topic || uncertainProgress(topic) || /通过|成功|完成|已解决|已修复/.test(topic))
    return '';
  // Weak action-object matches can end mid-phrase. Require a complete visible label.
  return topicLabels(topic).some(label => text.trimStart().startsWith(label)) ? topic : '';
}

function hasMixedSourcesInOneProject(ordered: WorkFact[]) {
  const first = ordered[0];
  return ordered.some(f => !!f.hash !== !!first.hash) && ordered.every(f => f.pid === first.pid);
}

export function progressHeading(item: WorkItem, ordered: WorkFact[]) {
  if (item.named || ordered.length < 2 || (!hasMixedSourcesInOneProject(ordered) && !ordered.some(f => f.key === item.titleSource && !f.hash)))
    return item.title;
  // A note's first line may describe a transient result, not the entire day's outcome.
  const first = ordered[0];
  const topic = explicitTopic(first.text);
  return topic && ordered.every(f => f.pid === first.pid && explicitTopic(f.text) === topic)
    ? topic
    : '工作进展';
}

function commitLine(subject: string, count: number): ProgressText {
  const line = describeCommit(subject);
  if (count < 2)
    return line;
  const suffix = `（${count} 次提交）`;
  const text = line.text + suffix;
  if (uncertainProgress(subject) || /!\s*[:：]/.test(subject))
    return { text };
  return { ...line, text, omitSuffix: suffix };
}

export class ProgressWriter {
  text = '';
  omissions: ProgressOmission[] = [];
  displayedCommits: string[] = [];

  heading(title: string) {
    this.text += `${this.text ? '\n\n' : ''}## ${title}\n`;
  }

  bullet(origin: string, line: ProgressText, nested = false) {
    this.text += `${this.text ? '\n' : ''}${nested ? '  ' : ''}- ${origin}`;
    if (line.displayedCommit)
      this.displayedCommits.push(line.displayedCommit);
    if (line.omitPrefix)
      this.omissions.push([this.text.length, line.omitPrefix]);
    this.text += nested ? line.text.replaceAll('\n', '\n  ') : line.text;
    if (line.omitSuffix)
      this.omissions.push([this.text.length - line.omitSuffix.length, line.omitSuffix]);
  }
}

function repeatedLabel(text: string, title: string) {
  if (!title || uncertainProgress(text) || explicitTopic(text) !== title || /!\s*[:：]/.test(text))
    return;
  const prefix = topicLabels(title).find(label => text.startsWith(label));
  if (!prefix)
    return;
  const rest = text.slice(prefix.length).trimStart();
  if (/^[\p{L}\p{N}]/u.test(rest))
    return text.slice(0, text.length - rest.length);
}

export function progressLines(ordered: ProgressFact[], title: string, mixedHeading?: string) {
  const lines: (ProgressText & { pid: string, noteSource?: string })[] = [];

  for (let i = 0; i < ordered.length; i++) {
    const fact = ordered[i];
    const previous = ordered[i - 1];
    if (title && fact.hash && !fact.separate && (!previous?.hash || previous.pid !== fact.pid)) {
      let end = i + 1;
      while (ordered[end]?.hash && ordered[end].pid === fact.pid)
        end++;
      const actions = workActions(ordered.slice(i, end), title, 'named');
      if (actions) {
        lines.push({ pid: fact.pid, text: actions });
        i = end - 1;
        continue;
      }
    }
    if (!fact.hash) {
      lines.push({ pid: fact.pid, text: `${fact.time} · ${noteLine(fact, title)}`, noteSource: fact.text });
      continue;
    }
    let count = 1;
    while (!fact.separate && ordered[i + 1]?.hash && ordered[i + 1].pid === fact.pid && ordered[i + 1].text === fact.text) {
      count++;
      i++;
    }
    const line = commitLine(fact.text, count);
    if (fact.timed) {
      lines.push({ pid: fact.pid, text: `${fact.time} · ${line.text}` });
      continue;
    }
    if (mixedHeading)
      line.omitPrefix ??= repeatedLabel(line.text, mixedHeading);
    if ((mixedHeading && count === 1) || (count > 1 && !title))
      line.displayedCommit = fact.key;
    lines.push({ pid: fact.pid, ...line });
  }
  return lines;
}

interface Progress {
  protectedFromGrouping: boolean
  item: WorkItem
  ordered: ProgressFact[]
  mixedHeading?: string
  summary?: string
}

export function reversal(text: string) {
  return /回滚|撤销|回退|还原|\b(?:revert|rollback)\b/i.test(text);
}

export function repeatableSubject(text: string) {
  return !reversal(text) && !briefCommit(commitDescription(text)) && !uncertainProgress(text) && !/!\s*[:：]/.test(text);
}

// Count identical standalone subjects only in the presentation. Never alter work membership.
function groupReportLines(entries: Progress[]) {
  const lines: Progress[] = [];
  const projects = new Map<string, Map<string, Progress>>();
  for (const entry of entries) {
    const [fact] = entry.ordered;
    if (entry.protectedFromGrouping || entry.ordered.length !== 1 || entry.item.facts.length !== 1 || !fact.hash || !repeatableSubject(fact.text)) {
      // Keep separate phases on either side of a rollback, a note or a user decision.
      for (const source of entry.ordered)
        projects.delete(source.pid);
      lines.push(entry);
      continue;
    }
    const subjects = projects.get(fact.pid) ?? new Map<string, Progress>();
    const previous = subjects.get(fact.text);
    if (!previous) {
      const line = { ...entry, ordered: [fact] };
      subjects.set(fact.text, line);
      projects.set(fact.pid, subjects);
      lines.push(line);
      continue;
    }
    previous.ordered.push(fact);
  }
  return lines;
}

// A shared module is a layout hint only. Do not change membership or infer a common outcome.
function modulePart(fact: WorkFact) {
  if (!fact.hash || /[，。；、,;]|\b[A-Z][A-Z0-9]+-\d+/.test(fact.text))
    return;
  const parts = classifiedAction(fact.text);
  if (!parts?.scope || parts.action.length > 40)
    return;
  const { type, scope, action } = parts;
  const label = categories[type];
  const subject = action.replace(/^(?:修复|调整|新增|完善|补充|实现|优化|重构|记录|测试|支持|添加|更新)/, '');
  const target = subject.match(/^([\u4E00-\u9FFF @]{3,16}?)(?=识别|展示|支持|增加|添加|显示|提供|允许|调整|更新|改为|接入|使用|引入|补充|切换|适配|移除|新增|启用|禁用|优化|修复|完善|校验|验证|限制|对接|导出|导入|渲染|加载)/)?.[1];
  if (!target || !/[\u4E00-\u9FFF]{3}/.test(target) || /^(?:部分|默认|其他|通用|公共|统一|所有|相关|当前|不同|多个)/.test(target))
    return;
  return { key: JSON.stringify([fact.pid, scope, type, target]), scope, label, action };
}

function combineModules(entries: Progress[], times: Map<string, number>) {
  const result: Progress[] = [];
  const part = (e: Progress) => e.ordered.length === 1 && e.item.facts.length === 1 && !e.protectedFromGrouping
    ? modulePart(e.ordered[0])
    : undefined;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    result.push(entry);
    const first = part(entry);
    if (!first)
      continue;
    const actions = [{ text: first.action, fact: entry.ordered[0] }];
    const start = times.get(entry.ordered[0].key)!;
    while (actions.length < 3 && i + 1 < entries.length) {
      const next = entries[i + 1];
      const candidate = part(next);
      if (candidate?.key !== first.key || actions.some(a => a.text === candidate.action)
        || Math.abs(start - times.get(next.ordered[0].key)!) > 10800) {
        break;
      }
      if ([...actions.map(a => a.text), candidate.action].join('、').length > 90)
        break;
      actions.push({ text: candidate.action, fact: next.ordered[0] });
      i++;
    }
    if (actions.length > 1) {
      actions.sort((a, b) => times.get(a.fact.key)! - times.get(b.fact.key)!);
      entry.ordered = actions.map(a => a.fact);
      const category = actions.every(a => a.text.startsWith(first.label)) ? '' : ` · ${first.label}`;
      entry.summary = `${first.scope}${category} · ${actions.map(a => a.text).join('、')}`;
    }
  }
  return result;
}

// A rollback may belong to another item. Detect reapplications before projecting
// the current item or removing facts that are already in the saved report.
function reapplications(rows: Stats['rows']) {
  const phases = new Map<string, number>();
  const subjects = new Map<string, Map<string, number>>();
  const timed = new Set<string>();
  for (const row of [...rows].sort((a, b) => a.ts - b.ts)) {
    const phase = phases.get(row.pid) ?? 0;
    if (reversal(row.subject)) {
      phases.set(row.pid, phase + 1);
      continue;
    }
    const seen = subjects.get(row.pid) ?? new Map<string, number>();
    if (seen.has(row.subject) && seen.get(row.subject) !== phase)
      timed.add(row.pid);
    seen.set(row.subject, phase);
    subjects.set(row.pid, seen);
  }
  return timed;
}

interface Increment {
  omit: (fact: WorkFact, protectedItem: boolean) => boolean
  reversed: Set<string>
}

export function reportProgress(store: Store, stats: Stats, filter: Filter, reader?: WorkReader, increment?: Increment) {
  const { from } = filter;
  const { config, projects } = store;
  const facts = selectNotes(store, filter);
  const categoriesByKey = new Map(facts.map(n => [`n:${n.id}`, n.category]));
  // Project the same scoped decisions onto today's facts only. Never copy a past title or plan.
  const savedWork = readWork(store, config);
  let decisions = savedWork.items;
  const protectedFromGrouping = new Set(decisions.map(i => i.id));
  for (const vote of savedWork.feedback) {
    if (!vote.accepted) {
      protectedFromGrouping.add(vote.id);
      protectedFromGrouping.add(vote.other);
    }
  }
  if (reader) {
    const { view } = readBoard(store, filter, reader, stats);
    decisions = view.items.flatMap((item) => {
      const refs = item.facts.filter(f => f.date === from);
      if (!refs.length)
        return [];
      const saved = decisions.find(d => d.id === item.id);
      return [{ id: item.id, refs, title: saved && saved.refs.every(r => refs.some(f => f.key === r.key && f.pid === r.pid)) ? saved.title : '', titleSource: item.titleSource, pinned: 0, finished: item.finished, plan: '' }];
    });
  }
  const rows = stats.rows.filter(r => !r.reason && r.date === from);
  const timed = reapplications(rows);
  const work = organizeWork(
    rows,
    facts,
    { items: decisions, feedback: savedWork.feedback },
    config.zone,
    [],
    new Map(projects.map(p => [p.id, p.issueSpace || ''])),
  );
  const entries: Progress[] = [];
  const times = new Map(stats.rows.map(r => [workCommitKey(r), r.ts]));
  // Notes carry minute precision. Keep their existing order and use seconds for commit ties.
  function chronological(a: WorkFact, b: WorkFact) {
    return a.time.localeCompare(b.time) || (a.hash && b.hash ? times.get(a.key)! - times.get(b.key)! : 0);
  }
  for (const item of work) {
    const protectedItem = protectedFromGrouping.has(item.id) || item.facts.some(f => protectedFromGrouping.has(f.key))
      || !!item.named || !!item.incomplete;
    const ordered = item.facts
      .filter(f => !increment?.omit(f, protectedItem))
      .map((f): ProgressFact => {
        if (!f.hash)
          return { ...f, category: categoriesByKey.get(f.key) };
        if (timed.has(f.pid))
          return { ...f, separate: true, timed: true };
        // The original report may contain the intervening rollback that omit() removes.
        return increment?.reversed.has(f.pid) ? { ...f, separate: true } : f;
      })
      .sort(chronological);
    if (!ordered.length)
      continue;
    const separate = ordered.some(f => f.separate);
    const actions = !separate && !item.named && workActions(ordered, item.title);
    const mixedHeading = hasMixedSourcesInOneProject(ordered) ? progressHeading(item, ordered) : undefined;
    entries.push({ item, protectedFromGrouping: protectedItem || separate, ordered, mixedHeading, summary: actions ? `${item.title} · ${actions}` : undefined });
  }
  return combineModules(groupReportLines(entries), times);
}
