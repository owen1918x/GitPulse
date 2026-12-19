import type { InjectionKey } from 'vue';
import type { Grain } from './buckets';
import type { ViewStats } from '@/client';
import { day, groupByProject, iso, period } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { useDebounce, useNow, watchDebounced } from '@vueuse/core';
import {
  addDays,
  differenceInCalendarDays,

  parseISO,
  startOfQuarter,
  subDays,
  subMonths,
} from 'date-fns';
import { computed, inject, nextTick, provide, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { empty, revision, useApp } from '@/client';
import { usePageFilters } from '@/stores/workspace';

import { statisticsCache } from '@/views/dashboard/composables/statisticsCache';
import { buckets, defaultGrain } from './buckets';

interface Detail {
  title: string
  from?: string
  to?: string
  project?: string
  /** `time` lists a dated drill chronologically instead of grouping it by project. */
  sort?: 'add' | 'del' | 'total' | 'time'
  projectFocus?: string
  excluded?: boolean
  sameProgress?: boolean
  active?: boolean
  dimension?: string
  match?: string
}

function createStatistics(analysis: boolean) {
  const { state, post, filter } = useApp();
  const route = useRoute();
  const active = computed(() => route.meta.statistics === (analysis ? 'analytics' : 'dashboard'));
  const now = useNow({ interval: 30000 });
  const today = computed(() => day(now.value, state.config.zone));
  const choices = ['今日', '昨日', '近七天', '本周', '上周', '本月', '上月', '本季度', '今年', '自定义'];
  const selected = ref(
    choices
      .slice(0, -1)
      .find(c => period(c, today.value).join() === `${filter.from},${filter.to}`) || '自定义',
  );
  const extra = ref(false);
  const expanded = ref(false);
  const compare = ref(false);
  const custom = ref<string[]>([]);
  const { resetPage } = usePageFilters(analysis, selected, setPeriod, compare, custom);
  const router = useRouter();
  const details = new Map<string, Detail>();
  const drill = computed(() => active.value && typeof route.query.drill === 'string' ? details.get(route.query.drill) : undefined);
  const pageSearch = ref('');
  const detailSearch = ref('');
  const search = computed({
    get: () => drill.value ? detailSearch.value : pageSearch.value,
    set: (value: string) => {
      if (drill.value)
        detailSearch.value = value;
      else pageSearch.value = value;
    },
  });
  const sorting = ref<Detail['sort']>();
  const projectFocus = ref('');
  // Commits reached from a date span several projects; they load in large pages so they can be grouped.
  const dated = computed(() => {
    const d = drill.value;
    return !!d?.from && !d.project && !d.active && !d.excluded && !d.dimension;
  });
  const singleDay = computed(() => dated.value && drill.value!.from === drill.value!.to);
  const grouped = computed(() => dated.value && !sorting.value);
  // The service only caches pages of up to 100 rows; a single day stays small enough to read whole.
  const pageSize = computed(() => !dated.value ? 50 : singleDay.value ? 500 : 100);
  const detailFilter = computed(() => {
    const d = drill.value;
    return { ...filter, from: d?.from ?? filter.from, to: d?.to ?? filter.to, ids: d?.project ? [d.project] : filter.ids };
  });
  const pageTerm = useDebounce(pageSearch, 300);
  // Reset together with the input when the drill changes, so a new drill never queries a stale term.
  const detailTerm = ref('');
  watchDebounced(detailSearch, (value) => {
    detailTerm.value = value;
  }, { debounce: 300 });
  const pageOffset = ref(0);
  const detailOffset = ref(0);
  const offset = computed({
    get: () => drill.value ? detailOffset.value : pageOffset.value,
    set: (value: number) => {
      if (drill.value)
        detailOffset.value = value;
      else pageOffset.value = value;
    },
  });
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
    if (selected.value === '本季度')
      return [iso(subMonths(first, 3)), iso(subMonths(last, 3))];
    if (selected.value === '今年')
      return [iso(subMonths(first, 12)), iso(subMonths(last, 12))];
    return [iso(subDays(first, gap)), iso(subDays(last, gap))];
  });
  watch([today, active], () => {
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
    if (s === '本季度') {
      filter.from = iso(startOfQuarter(parseISO(today.value)));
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
  // A refresh can reuse rows only while project membership and settings stay unchanged.
  function scope() {
    return JSON.stringify([state.config, state.projects.map(p => [p.id, p.enabled, p.link, p.upstream, p.group, p.tags, p.ignore, p.selected, p.branch])]);
  }
  let previousScope = scope();
  let safeRevision = revision.value;
  watch(revision, (value) => {
    const next = scope();
    if (next !== previousScope)
      safeRevision = value;
    previousScope = next;
  }, { flush: 'sync' });
  const { data, error, isFetching, refetch, isPlaceholderData } = useQuery<ViewStats>({
    // Detail search and pagination do not change the aggregate metrics.
    // Retain only non-interactive aggregates during a range change, never stale rows.
    placeholderData(previous, query) {
      if (!previous || !query || !enabled.value || Number(query.queryKey[1]) < safeRevision)
        return undefined;
      const sameFilter = JSON.stringify(query.queryKey[2]) === JSON.stringify(filter);
      if (sameFilter && query.queryKey[3] === pageTerm.value && query.queryKey[4] === pageOffset.value)
        return previous;
      if (query.queryKey[1] !== revision.value || (!analysis && !sameFilter))
        return undefined;
      return { ...previous, rows: [], total: 0 };
    },
    queryKey: computed(() => [
      'stats',
      revision.value,
      { ...filter },
      pageTerm.value,
      pageOffset.value,
    ]),
    queryFn: () =>
      post<ViewStats>('/stats', {
        filter,
        offset: pageOffset.value,
        limit: 50,
        excluded: false,
        search: pageTerm.value,
      }),
    enabled: computed(() => enabled.value && (!drill.value || !!drill.value.active)),
    retry: false,
    ...statisticsCache,
  });
  const summary = (from: string, to: string, sameProgress = false) =>
    post<ViewStats>('/stats', { filter: { ...filter, from, to }, summary: true, sameProgress });
  // A same-progress comparison depends on the current second. Refresh it on remount.
  const sameProgress = computed(() => !compare.value && ['今日', '本周', '本月', '本季度', '今年', '近七天', '14 天', '30 天', '90 天'].includes(selected.value));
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
        sameProgress.value,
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
  const serverSort = computed(() => sorting.value === 'time' ? undefined : sorting.value);
  const detailQuery = useQuery({
    queryKey: computed(() => ['drill', revision.value, detailFilter.value, detailTerm.value, detailOffset.value, serverSort.value, drill.value]),
    queryFn: () => post<ViewStats>('/stats', { filter: detailFilter.value, sameProgress: drill.value?.sameProgress, offset: detailOffset.value, limit: pageSize.value, search: detailTerm.value, sort: serverSort.value, excluded: !!drill.value?.excluded, dimension: drill.value?.dimension, key: drill.value?.match }),
    enabled: computed(() => enabled.value && !!drill.value && !drill.value.active),
    retry: false,
    ...statisticsCache,
  });
  const stats = computed(() => !error.value && data.value ? data.value : empty());
  const detailStats = computed(() => drill.value && !drill.value.active ? detailQuery.data.value ?? empty() : stats.value);
  const detailsPending = computed(() => drill.value ? detailQuery.isFetching.value || detailSearch.value !== detailTerm.value : (isPlaceholderData.value && !data.value?.rows.length) || pageSearch.value !== pageTerm.value || (isFetching.value && !data.value));
  const detailCount = computed(() => detailsPending.value || detailStats.value.status === '不可用' ? '—' : detailStats.value.total);
  function retry() {
    if (drill.value) {
      void detailQuery.refetch();
      return;
    }
    if (enabled.value && !isFetching.value)
      void refetch();
  }
  const known = computed(() => stats.value.status !== '不可用');
  const metrics = computed(() => stats.value.metrics);
  const projects = computed(() => new Map(state.projects.map(project => [project.id, project])));
  const name = (id: string) => projects.value.get(id)?.name || id;
  const dayView = computed(() => groupByProject(dated.value ? detailStats.value.rows : [], name));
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
  const seriesData = computed(() => analysis ? stats.value : trend.error.value ? undefined : trend.data.value);
  const partialTrend = computed(() => seriesData.value?.status === '部分完整');
  const resolution = ref<Grain | '自动'>('自动');
  const graphStart = computed(() => analysis ? filter.from : trendStart.value);
  const grain = computed(() => resolution.value === '自动' ? defaultGrain(differenceInCalendarDays(parseISO(filter.to), parseISO(graphStart.value)) + 1) : resolution.value);
  const graph = computed(() => {
    const dataset = seriesData.value;
    if (!enabled.value || !dataset || dataset.status === '不可用')
      return [];
    return buckets(graphStart.value, filter.to, grain.value, dataset.daily, partialTrend.value);
  });
  const prior = computed(() => {
    const dataset = analysis ? prev.data.value : trend.data.value;
    if (!dataset || dataset.status !== '完整' || seriesData.value?.status !== '完整' || (analysis && prev.error.value) || !range.value[0])
      return [];
    const start = analysis ? range.value[0] : iso(subDays(parseISO(trendStart.value), days.value));
    const end = analysis ? range.value[1] : iso(subDays(parseISO(trendStart.value), 1));
    const groups = buckets(start, end, grain.value, Object.keys(dataset.daily).length ? dataset.daily : { [start]: 0 }, false);
    return groups.slice(0, graph.value.length).map((g, i) => ({ key: graph.value[i].key, date: g.key, end: g.end, value: g.value, label: g.label }));
  });
  watch([() => JSON.stringify(filter), pageTerm], () => {
    pageOffset.value = 0;
  });
  watch([detailTerm, sorting, pick, key], () => {
    detailOffset.value = 0;
  });
  let position = 0;
  let anchor: HTMLElement | null = null;
  let keepFocus = false;
  function remember(info: Detail) {
    const id = crypto.randomUUID();
    details.set(id, info);
    if (details.size > 100)
      details.delete(details.keys().next().value!);
    return id;
  }
  function showDetail(info: Detail) {
    if (!drill.value) {
      const body = list.value?.closest('.split-body');
      position = body?.scrollTop ?? 0;
      anchor = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    void router.push({ query: { ...route.query, drill: remember(info) } });
  }
  function back() {
    router.back();
  }
  watch(drill, async (d, old) => {
    if (!active.value)
      return;
    sorting.value = d?.sort;
    projectFocus.value = d?.projectFocus ?? '';
    detailOffset.value = 0;
    detailSearch.value = detailTerm.value = '';
    pick.value = d?.dimension ?? '';
    key.value = d?.match ?? '';
    await nextTick();
    const kept = keepFocus && document.activeElement instanceof HTMLButtonElement && !document.activeElement.disabled;
    keepFocus = false;
    if (d) {
      if (!kept)
        list.value?.focus({ preventScroll: true });
    }
    else if (old) {
      const body = list.value?.closest('.split-body');
      if (body)
        body.scrollTop = position;
      anchor?.focus({ preventScroll: true });
    }
  });
  function selectDate(d: string, end = d, project?: string, comparison = false) {
    const cutoff = comparison && analysis && sameProgress.value && end === range.value[1];
    showDetail({ title: project ? name(project) : '提交明细', from: d, to: end, project, sameProgress: cutoff });
  }
  function selectProject(id: string) {
    showDetail({ title: name(id), project: id });
  }
  function showAll() {
    showDetail(filter.from && filter.to ? { title: '提交明细', from: filter.from, to: filter.to } : { title: '提交明细' });
  }
  /** Moves a single-day drill to the adjacent day in place, so going back still returns to the page. */
  function shiftDay(delta: number) {
    const d = drill.value;
    if (!d?.from || !singleDay.value)
      return;
    const next = iso(addDays(parseISO(d.from), delta));
    if (next > today.value)
      return;
    // Repeated clicks on the day buttons should not lose their place; rows are replaced, so focus there moves to the list.
    keepFocus = !!(document.activeElement as HTMLElement | null)?.closest('.day-nav');
    void router.replace({ query: { ...route.query, drill: remember({ ...d, from: next, to: next, sameProgress: false, sort: sorting.value, projectFocus: projectFocus.value }) } });
  }
  function reset() {
    compare.value = false;
    custom.value = [];
    filter.ids = [];
    filter.people = [];
    filter.team = filter.tag = filter.group = '';
    search.value = pick.value = key.value = '';
    resetPage();
  }

  return {
    drill,
    isPlaceholderData,
    showDetail,
    back,
    detailStats,
    detailFilter,
    sorting,
    projectFocus,
    dated,
    singleDay,
    dayView,
    grouped,
    pageSize,
    shiftDay,
    detailError: computed(() => drill.value ? detailQuery.error.value : error.value),
    grain,
    resolution,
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
    detailsPending,
    detailCount,
    retry,
    summary,
    prev,
    graph,
    partialTrend,
    stats,
    known,
    metrics,
    name,
    clock,
    projects,
    distribution,

    selectDate,
    selectProject,
    showAll,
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
