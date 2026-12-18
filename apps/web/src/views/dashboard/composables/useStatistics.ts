import type { InjectionKey } from 'vue';
import type { ViewStats } from '@/client';
import { day, iso, period } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { useDebounce, useNow } from '@vueuse/core';
import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  parseISO,
  subDays,
  subMonths,
} from 'date-fns';
import { computed, inject, nextTick, provide, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { empty, revision, useApp } from '@/client';
import { statisticsCache } from '@/views/dashboard/composables/statisticsCache';

function createStatistics(analysis: boolean) {
  const { state, post, filter } = useApp();
  const route = useRoute();
  const active = computed(() => route.meta.statistics === (analysis ? 'analytics' : 'dashboard'));
  const now = useNow({ interval: 30000 });
  const today = computed(() => day(now.value, state.config.zone));
  const choices = ['今日', '昨日', '近七天', '本周', '上周', '本月', '上月', '今年', '自定义'];
  const selected = ref(
    choices
      .slice(0, -1)
      .find(c => period(c, today.value).join() === `${filter.from},${filter.to}`) || '自定义',
  );
  const extra = ref(false);
  const expanded = ref(false);
  const compare = ref(false);
  const custom = ref<string[]>([]);
  const search = ref('');
  const term = useDebounce(search, 300);
  const offset = ref(0);
  const list = ref<HTMLElement>();
  const pick = ref('');
  const key = ref('');
  const range = computed(() => {
    if (compare.value && custom.value.length)
      return custom.value;
    if (!filter.from || !filter.to)
      return ['', ''];
    const first = parseISO(filter.from);
    const last = parseISO(filter.to);
    const gap = selected.value === '本周' ? 7 : differenceInCalendarDays(last, first) + 1;
    if (selected.value === '上月')
      return [iso(subMonths(first, 1)), iso(subDays(first, 1))];
    if (selected.value === '本月')
      return [iso(subMonths(first, 1)), iso(subMonths(last, 1))];
    if (selected.value === '今年')
      return [iso(subMonths(first, 12)), iso(subMonths(last, 12))];
    return [iso(subDays(first, gap)), iso(subDays(last, gap))];
  });
  watch(today, () => {
    if (active.value)
      setPeriod(selected.value);
  });
  function setPeriod(s: string) {
    selected.value = s;
    if (/^\d+ 天$/.test(s)) {
      filter.from = iso(subDays(parseISO(today.value), Number.parseInt(s) - 1));
      filter.to = today.value;
      return;
    }
    if (s !== '自定义')
      [filter.from, filter.to] = period(s, today.value);
  }
  const enabled = computed(
    () =>
      active.value
      && !!filter.from
      && !!filter.to
      && filter.to >= filter.from
      && state.projects.some(p => p.enabled),
  );
  const { data, error, isFetching } = useQuery({
    queryKey: computed(() => [
      'stats',
      revision.value,
      { ...filter },
      term.value,
      offset.value,
      pick.value,
      key.value,
    ]),
    queryFn: () =>
      post<ViewStats>('/stats', {
        filter,
        offset: offset.value,
        limit: 50,
        search: term.value,
        dimension: pick.value,
        key: key.value,
      }),
    enabled,
    retry: false,
    ...statisticsCache,
  });
  const summary = (from: string, to: string, sameProgress = false) =>
    post<ViewStats>('/stats', { filter: { ...filter, from, to }, summary: true, sameProgress });
  // A same-progress comparison depends on the current second. Refresh it on remount.
  const prev = useQuery({
    queryKey: computed(() => [
      'compare',
      revision.value,
      { ...filter },
      range.value,
      compare.value,
      selected.value,
    ]),
    queryFn: () =>
      summary(
        range.value[0],
        range.value[1],
        !compare.value && ['今日', '本周', '本月', '今年', '近七天'].includes(selected.value),
      ),
    enabled: computed(() => enabled.value && (analysis || expanded.value) && !!range.value[0] && range.value[0] <= range.value[1]),
    retry: false,
    ...statisticsCache,
    staleTime: 0,
  });
  const days = ref(14);
  const trendStart = computed(() =>
    iso(subDays(parseISO(filter.to || today.value), days.value - 1)),
  );
  const trend = useQuery({
    queryKey: computed(() => ['trend', days.value, revision.value, { ...filter }]),
    queryFn: () => summary(iso(subDays(parseISO(trendStart.value), days.value)), filter.to),
    enabled: computed(() => enabled.value && !analysis && expanded.value),
    ...statisticsCache,
  });
  const stats = computed(() => data.value || empty());
  const known = computed(() => stats.value.status !== '不可用');
  const metrics = computed(() => stats.value.metrics);
  const projects = computed(() => new Map(state.projects.map(project => [project.id, project])));
  const name = (id: string) => projects.value.get(id)?.name || id;
  const clock = computed(() => new Intl.DateTimeFormat('zh-CN', {
    timeZone: state.config.zone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }));
  const distribution = computed(() =>
    Object.entries(stats.value.projects)
      .map(([id, m]) => ({ key: name(id), value: m.add + m.del, id }))
      .filter(v => v.value > 0)
      .sort((a, b) => b.value - a.value),
  );
  const graph = computed(() => {
    const values = analysis ? stats.value.daily : trend.data.value?.daily || {};
    if (!enabled.value || !Object.keys(values).length)
      return [];
    const start = analysis ? filter.from : trendStart.value;
    if (differenceInCalendarDays(parseISO(filter.to), parseISO(start)) > 730)
      return Object.entries(values).map(([key, value]) => ({ key, value }));
    return eachDayOfInterval({ start: parseISO(start), end: parseISO(filter.to) }).map(d => ({
      key: iso(d),
      value: values[iso(d)] || 0,
    }));
  });
  const prior = computed(() => {
    const dataset = analysis ? prev.data.value : trend.data.value;
    if (!dataset || dataset.status === '不可用' || !range.value[0])
      return [];
    const start = analysis ? parseISO(range.value[0]) : subDays(parseISO(trendStart.value), days.value);
    const origin = parseISO(analysis ? filter.from : trendStart.value);
    return graph.value.flatMap(({ key }) => {
      const date = iso(addDays(start, differenceInCalendarDays(parseISO(key), origin)));
      if (analysis && date > range.value[1])
        return [];
      return [{ key, value: dataset.daily[date] || 0 }];
    });
  });
  watch([() => JSON.stringify(filter), term, pick, key], () => {
    offset.value = 0;
  });
  function scroll() {
    nextTick(() =>
      list.value?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      }),
    );
  }
  function selectDate(d: string) {
    selected.value = '自定义';
    filter.from = filter.to = d;
    pick.value = '';
    scroll();
  }
  function selectProject(s: string) {
    filter.ids = distribution.value.filter(d => d.key === s).map(p => p.id);
    scroll();
  }
  function reset() {
    compare.value = false;
    custom.value = [];
    filter.ids = [];
    filter.people = [];
    filter.team = filter.tag = filter.group = '';
    search.value = pick.value = key.value = '';
    setPeriod('今日');
  }

  return {
    days,
    expanded,
    prior,
    analysis,
    today,
    choices,
    selected,
    extra,
    compare,
    custom,
    search,
    offset,
    list,
    pick,
    key,
    range,
    setPeriod,
    enabled,
    error,
    isFetching,
    summary,
    prev,
    graph,
    stats,
    known,
    metrics,
    name,
    clock,
    projects,
    distribution,
    scroll,
    selectDate,
    selectProject,
    reset,
  };
}
const statisticsKey: InjectionKey<ReturnType<typeof createStatistics>> = Symbol('statistics');
export function provideStatistics(analysis: boolean) {
  const context = createStatistics(analysis);
  provide(statisticsKey, context);
  return context;
}
export function useStatistics() {
  const context = inject(statisticsKey);
  if (!context)
    throw new Error('统计组件需要在统计页面内使用');
  return context;
}
