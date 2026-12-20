import type { Config, Filter, Stats } from '@gitpulse/shared';
import type { Ref } from 'vue';
import { personId } from '@gitpulse/shared';
import { computed } from 'vue';
import { useApp } from '@/client';
import { filterIssue } from '@/stores/filterMemory';
import { useStatistics } from '../composables/useStatistics';

export interface Option { value: string, label: string, description?: string, keywords?: string, scope?: boolean }
export function peopleLabel(people: string[], config: Config, authors: Stats['people'] = []) {
  return people.map((s) => {
    if (s === 'scope:following')
      return '已关注人员';
    if (s.startsWith('scope:team:'))
      return s.slice(11);
    if (s.startsWith('scope:collection:'))
      return config.collections.find(c => `scope:collection:${c.id}` === s)?.name || '集合已失效';
    if (!s.startsWith('id:'))
      return s;
    const id = s.slice(3);
    return authors.find(p => personId(config, p.email) === id)?.name || Object.values(config.aliases).find(a => a.id === id)?.name || config.aliases[id]?.name || id;
  }).join('、') || '全部人员';
}
export function useFilterOptions() {
  const { filter } = useApp();
  return useOptions(computed(() => filter), useStatistics().stats);
}
export function useOptions(target: Ref<Pick<Filter, 'ids' | 'people' | 'team' | 'tag' | 'group'>>, stats: Ref<Pick<Stats, 'people'>>) {
  const { state } = useApp();
  const projects = computed(() => state.projects.filter(p => p.enabled && !p.link));
  const projectOptions = computed(() => {
    const names = new Set<string>();
    const duplicates = new Set<string>();
    for (const p of projects.value) {
      if (names.has(p.name))
        duplicates.add(p.name);
      names.add(p.name);
    }
    return projects.value.map(p => ({ label: p.name, value: p.id, keywords: p.path, description: duplicates.has(p.name) ? p.path : undefined }));
  });
  const groups = computed(() => [...new Set(projects.value.map(p => p.group).filter(Boolean))]);
  const tags = computed(() => [...new Set(projects.value.flatMap(p => p.tags.split(/[,，\s]+/)).filter(Boolean))]);
  const teams = computed(() => [...new Set(stats.value.people.map(p => p.team).filter(Boolean))]);
  const peopleOptions = computed(() => {
    const config = state.config;
    const ignored = new Set(config.ignored);
    const following = new Set(config.following);
    const result: Option[] = [{ label: '已关注人员', value: 'scope:following', scope: true }, ...(config.collections ?? []).map(c => ({ label: c.name, value: `scope:collection:${c.id}`, description: '人员集合', scope: true }))];
    const items = new Map<string, Option>();
    for (const p of stats.value.people) {
      const id = personId(config, p.email);
      if (ignored.has(id) || p.bot)
        continue;
      const current = items.get(id);
      if (current) {
        current.keywords += ` ${p.email} ${p.author}`;
        continue;
      }
      const me = config.meId ? config.meId === id : config.me === p.name;
      items.set(id, { label: me ? `我 · ${p.name}` : p.name, value: `id:${id}`, description: p.email, keywords: p.author });
    }
    const order = (o: Option) => Number(following.has(o.value.slice(3)));
    return [...result, ...[...items.values()].sort((a, b) => order(b) - order(a))];
  });
  const selfLabel = computed(() => {
    const { me, meId } = state.config;
    return me && !meId && target.value.people[0] === me ? `我 · ${me}` : undefined;
  });
  const issue = computed(() => filterIssue(target.value, state.config, state.projects, stats.value.people));
  return { projectOptions, peopleOptions, selfLabel, groups, teams, tags, issue };
}
