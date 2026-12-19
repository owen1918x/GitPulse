import type { Store } from '@gitpulse/database';
import type { Config, Filter, Stats } from '@gitpulse/shared';
import { stats } from '@gitpulse/git-engine';
import { resolvePeople } from '@gitpulse/git-engine/rules';
import { day, includeWorkNotes, personId } from '@gitpulse/shared';

export type Plan = Config['plans'][number];
export function planFilter(p: Plan, date: string): Filter {
  const { people, ids, team, group, tag } = p;
  return { from: date, to: date, people, ids, team, group, tag };
}
/**
 * Whether a scheduled report is unrunnable for reasons syncing cannot change: its projects are gone, or
 * its people are ignored, sit in a deleted or fully ignored collection, or the owner of the daily report
 * is unset. People merely missing from the index are not checked here, since a sync may bring them back.
 */
export function unrunnable(store: Store, c: Config, filter: Filter, plan?: Plan) {
  if (plan?.ids.some(id => !store.projects.some(p => p.id === id && p.enabled && !p.link)))
    return true;
  if (!plan && (!c.meId || c.ignored.includes(c.meId)))
    return true;
  return filter.people.some(k =>
    (k.startsWith('id:') && c.ignored.includes(k.slice(3)))
    || (k.startsWith('scope:collection:') && !c.collections.find(g => `scope:collection:${g.id}` === k)?.members.some(id => !c.ignored.includes(id))));
}
export function planScope(store: Store, c: Config, filter: Filter, authors: Stats['people']) {
  const projects = store.projects.filter(p => p.enabled);
  const active = projects.filter(p => !p.link && (!filter.group || p.group === filter.group) && (!filter.tag || p.tags.split(/[,，\s]+/).includes(filter.tag)) && (!filter.ids.length || filter.ids.includes(p.id)));
  const available = authors.filter(p => !c.ignored.includes(personId(c, p.email)));
  const people = available.filter(p => !filter.team || p.team === filter.team);
  const emails = resolvePeople(c, people, filter.people);
  const sources = projects.filter(p => active.some(a => a.id === (p.link || p.id)));
  const invalid = filter.ids.some(id => !projects.some(p => p.id === id && !p.link)) || !active.length || filter.people.some(k => !resolvePeople(c, available, [k]).size) || ((filter.people.length || filter.team) && !emails.size);
  const personalNotes = includeWorkNotes(filter, c, !projects.length);
  return { invalid, personalNotes, emails: [...emails], ids: sources.map(p => p.id), authorized: sources.every(p => p.ai) };
}
export function registerPlans(store: Store, c: Config, old: Config) {
  const today = day(Date.now(), c.zone);
  if (new Set(c.plans.map(p => p.id)).size !== c.plans.length)
    throw new Error('报告计划标识重复');
  if (c.auto && !old.auto && (!c.meId || c.ignored.includes(c.meId)))
    throw new Error('请先在人员管理中设置有效的本人身份，或添加指定人员的报告计划');
  if (c.auto && c.autoAI && (!old.autoAI || !old.auto)) {
    const filter = { from: today, to: today, ids: [], people: [`id:${c.meId}`], team: '', tag: '', group: '' };
    store.put('grant', 'daily', planScope(store, c, filter, stats(store, filter, true).people));
  }
  for (const p of c.plans) {
    const before = old.plans.find(x => x.id === p.id);
    if (!p.enabled || JSON.stringify(p) === JSON.stringify(before))
      continue;
    if (before?.issue && p.issue && p.ai)
      throw new Error('请先在报告计划中重新确认数据范围');
    const filter = planFilter(p, today);
    const scope = planScope(store, c, filter, stats(store, filter, true).people);
    if (scope.invalid)
      throw new Error(`计划「${p.name}」的人员或项目范围无效，请重新选择`);
    if (!before?.enabled)
      store.put('clock', `start:${p.id}`, today);
    p.issue = '';
    if (!p.ai)
      store.remove('grant', p.id);
    else if (!before?.ai || before.authorization !== p.authorization)
      store.put('grant', p.id, scope);
  }
  for (const p of old.plans) {
    if (!c.plans.some(x => x.id === p.id))
      store.remove('grant', p.id);
  }
}
export function canRunAI(store: Store, id: string, current: ReturnType<typeof planScope>, rows: Stats['rows']) {
  const grant = store.get<ReturnType<typeof planScope>>('grant', id);
  if (!grant || current.invalid || !current.authorized || (current.personalNotes && !grant.personalNotes))
    return false;
  const projects = new Set(grant.ids);
  const emails = new Set(grant.emails);
  return rows.every(r => r.reason || (projects.has(r.pid) && projects.has(r.source) && emails.has(r.email))) && current.emails.every(x => emails.has(x)) && current.ids.every(x => projects.has(x));
}
