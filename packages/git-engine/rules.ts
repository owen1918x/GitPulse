import type { CommitRule, Config, Stats } from '@gitpulse/shared';
import { personId } from '@gitpulse/shared';
import { RE2JS } from 're2js';

export function compileRule(r: CommitRule) {
  const pattern = r.pattern.toLowerCase();
  const regex = r.match === '正则' ? RE2JS.compile(r.pattern, RE2JS.CASE_INSENSITIVE) : undefined;
  return (subject: string, author: string, email: string) => {
    const text = r.field === '作者' ? author : r.field === '邮箱' ? email : subject;
    if (regex)
      return regex.test(text);
    const value = text.toLowerCase();
    switch (r.match) {
      case '开头':return value.startsWith(pattern);
      case '结尾':return value.endsWith(pattern);
      case '完全匹配':return value === pattern;
      default:return value.includes(pattern);
    }
  };
}
export function resolvePeople(c: Config, people: Stats['people'], selection: string[]) {
  const ids = new Set<string>();
  const teams = new Set<string>();
  const legacy = new Set<string>();
  for (const key of selection) {
    if (key.startsWith('id:'))
      ids.add(key.slice(3));
    else if (key === 'scope:following')
      c.following.forEach(id => ids.add(id));
    else if (key.startsWith('scope:collection:'))
      c.collections.find(g => g.id === key.slice(17))?.members.forEach(id => ids.add(id));
    else if (key.startsWith('scope:team:'))
      teams.add(key.slice(11));
    else if (!key.startsWith('scope:'))
      legacy.add(key);
  }
  const restricted = selection.some(k => !k.startsWith('scope:team:'));
  return new Set(people.filter(p => (!teams.size || teams.has(p.team)) && (!restricted || ids.has(personId(c, p.email)) || legacy.has(p.email) || legacy.has(p.name))).map(p => p.email));
}
