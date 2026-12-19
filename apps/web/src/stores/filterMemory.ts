import type { Config, Filter, Project, Stats } from '@gitpulse/shared';
import { filterSchema, personId } from '@gitpulse/shared';
import { useStorage } from '@vueuse/core';

export interface Snapshot { filter: Filter, period: string, compare: string[] }
export type Preset = Snapshot & { name: string };
export const presets = useStorage<Preset[]>('gp-filter-presets-v1', [], undefined, { serializer: {
  read(raw) {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(p => typeof p?.name === 'string' && p.name && validSnapshot(p)) : [];
  },
  write: value => JSON.stringify(value),
} });
export const preferred = useStorage('gp-preferred-filter', '');
export const remembered = useStorage<Snapshot | null>('gp-analysis-filter-v1', null, undefined, { serializer: { read(raw) {
  const value = JSON.parse(raw);
  return validSnapshot(value) ? value : null;
}, write: v => JSON.stringify(v) } });
export function validSnapshot(item: Snapshot | undefined | null): item is Snapshot {
  if (!item || !filterSchema.safeParse(item.filter).success || !Array.isArray(item.compare))
    return false;
  if (item.compare.length && (item.compare.length !== 2 || !filterSchema.safeParse({ ...item.filter, from: item.compare[0], to: item.compare[1] }).success))
    return false;
  return ['今日', '昨日', '近七天', '本周', '上周', '本月', '上月', '本季度', '今年', '自定义', '14 天', '30 天', '90 天'].includes(item.period);
}
export function snapshot(filter: Filter, period: string, compare: string[]): Snapshot {
  return { filter: { ...filter, people: [...filter.people], ids: [...filter.ids] }, period, compare: [...compare] };
}

export function filterIssue(filter: Pick<Filter, 'people' | 'ids' | 'team' | 'tag' | 'group'>, config: Config, projects: Project[], authors?: Stats['people']) {
  const eligible = projects.filter(p => p.enabled && !p.link);
  const active = eligible.filter(p => (!filter.group || p.group === filter.group) && (!filter.tag || p.tags.split(/[,，\s]+/).includes(filter.tag)));
  if (filter.ids.some(id => !eligible.some(p => p.id === id)) || (filter.group && !eligible.some(p => p.group === filter.group)) || (filter.tag && !eligible.some(p => p.tags.split(/[,，\s]+/).includes(filter.tag))))
    return '部分项目条件已失效';
  if ((filter.group || filter.tag) && !active.some(p => !filter.ids.length || filter.ids.includes(p.id)))
    return '项目条件没有交集';
  const ignored = new Set(config.ignored);
  const known = authors?.length ? new Set(authors.filter(p => !p.bot).map(p => personId(config, p.email))) : undefined;
  const available = (id: string) => !ignored.has(id) && (!known || known.has(id));
  const teams = new Set((authors ?? []).map(p => p.team));
  if (known && filter.team && !teams.has(filter.team))
    return '团队已失效';
  for (const key of filter.people) {
    if (key.startsWith('scope:collection:')) {
      const collection = config.collections.find(c => `scope:collection:${c.id}` === key);
      if (!collection)
        return '人员集合已删除';
      if (!collection.members.some(available))
        return '人员集合没有可用成员';
    }
    if (key === 'scope:following' && !config.following.some(available))
      return '还没有可统计的已关注人员';
    if (key.startsWith('scope:team:') && known && !teams.has(key.slice(11)))
      return '团队已失效';
    if (key.startsWith('id:') && !available(key.slice(3)))
      return '部分人员条件已失效';
  }
  return '';
}
