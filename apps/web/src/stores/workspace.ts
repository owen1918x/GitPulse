import type { Filter, State, Task } from '@gitpulse/shared';
import type { Ref } from 'vue';
import type { Snapshot } from './filterMemory';
import {
  configSchema,
  day,
  defaultPeople,

} from '@gitpulse/shared';
import { computed, hasInjectionContext, inject, reactive, ref, watch } from 'vue';
import { routeLocationKey, useRoute, useRouter } from 'vue-router';
import { post } from '@/api/http';
import { notify } from '@/services/notify';
import { filterIssue, preferred, presets, remembered, snapshot, validSnapshot } from './filterMemory';

export const ready = ref(false);
const initial = configSchema.parse({});
const state = reactive<State & { startup?: boolean }>({
  config: initial,
  projects: [],
  notes: [],
  reports: [],
  logs: [],
  aiCalls: [],
  tasks: [],
  git: '',
  agents: [],
  keys: [],
  backups: [],
  desktop: false,
});
const today = day(Date.now(), initial.zone);
const filter = reactive<Filter>({
  from: today,
  to: today,
  ids: [],
  people: [],
  team: '',
  group: '',
  tag: '',
});
const home = reactive<Filter>({ ...filter });
const analytics = reactive<Filter>({ ...filter });
const homeState = ref<Snapshot>();
export const invalidFilters = computed(() => {
  if (!ready.value)
    return [];
  const defaults = { ...filter, people: defaultPeople(state.config) };
  const targets = [
    { id: 'default', title: '默认人员范围', filter: defaults, to: { path: '/people' } },
    ...presets.value.map(p => ({ id: `preset:${p.name}`, title: p.name, filter: p.filter, to: { path: '/analytics', query: { preset: p.name } } })),
  ];
  if (homeState.value)
    targets.push({ id: 'home', title: '工作台', filter: homeState.value.filter, to: { path: '/' } });
  if (validSnapshot(remembered.value))
    targets.push({ id: 'analysis', title: '统计分析', filter: remembered.value.filter, to: { path: '/analytics' } });
  const seen = new Set<string>();
  return targets.flatMap((t) => {
    const text = filterIssue(t.filter, state.config, state.projects);
    if (!text)
      return [];
    const key = JSON.stringify([text, t.filter.people, t.filter.ids, t.filter.team, t.filter.group, t.filter.tag]);
    if (seen.has(key))
      return [];
    seen.add(key);
    return [{ id: t.id, title: t.title, text, to: t.to }];
  });
});
let initialized = false;
function setDefaults() {
  const current = day(Date.now(), state.config.zone);
  Object.assign(filter, { from: current, to: current, people: defaultPeople(state.config) });
}
export function usePageFilters(analysis: boolean, selected: Ref<string>, setPeriod: (key: string) => void, compare: Ref<boolean>, custom: Ref<string[]>) {
  const page = analysis ? analytics : home;
  const route = useRoute();
  function restore(item?: Snapshot | null) {
    if (validSnapshot(item)) {
      Object.assign(page, snapshot(item.filter, item.period, item.compare).filter);
      compare.value = !!item.compare.length;
      custom.value = [...item.compare];
      setPeriod(item.period);
    }
    else {
      Object.assign(page, { ids: [], people: defaultPeople(state.config), group: '', team: '', tag: '' });
      compare.value = false;
      custom.value = [];
      setPeriod(analysis ? '30 天' : '今日');
    }
  }
  function resetPage() {
    restore(analysis ? presets.value.find(p => p.name === preferred.value) : undefined);
  }
  const item = analysis ? remembered.value : homeState.value;
  if ((analysis && !initialized && preferred.value) || !item)
    resetPage();
  else restore(item);
  if (analysis) {
    initialized = true;
    const router = useRouter();
    watch(() => route.query.preset, (name) => {
      if (route.path !== '/analytics' || typeof name !== 'string')
        return;
      const preset = presets.value.find(p => p.name === name);
      if (preset)
        restore(preset);
      void router.replace('/analytics');
    }, { immediate: true });
    watch(() => route.query.project, (project) => {
      if (route.path === '/analytics' && typeof project === 'string' && project) {
        page.ids = [project];
        page.group = '';
        page.tag = '';
      }
    }, { immediate: true });
    watch(() => route.query.source, (source) => {
      if (route.path === '/analytics' && source === 'home' && homeState.value) {
        restore(homeState.value);
        void router.replace('/analytics');
      }
    }, { immediate: true });
    watch([() => page.ids.join(','), () => page.group, () => page.tag], () => {
      const { project, ...query } = route.query;
      if (route.path === '/analytics' && project && (page.ids.length !== 1 || page.ids[0] !== project || page.group || page.tag))
        void router.replace({ query });
    });
  }
  watch([page, selected, compare, custom], () => {
    const next = snapshot(page, selected.value, compare.value ? custom.value : []);
    if (!validSnapshot(next))
      return;
    if (analysis)
      remembered.value = next;
    else homeState.value = next;
  }, { deep: true, immediate: true });
  return { resetPage };
}
export const revision = ref(0);
let saved = '';
let pending = 0;
async function refresh(force = false) {
  const key = ++pending;
  const value = await post<State>('/state');
  if (key !== pending)
    return;
  const first = !ready.value;
  const dirty = !force && !first && saved !== JSON.stringify(state.config);
  if (dirty)
    value.config = state.config;
  else saved = JSON.stringify(value.config);
  Object.assign(state, value);
  if (first || !dirty)
    setDefaults();
  ready.value = true;
  revision.value++;
}
async function save() {
  const before = JSON.stringify(state.config);
  await post('/config', state.config);
  saved = before;
  const previous = JSON.stringify(filter.people);
  setDefaults();
  if (previous !== JSON.stringify(filter.people)) {
    for (const page of [home, analytics]) {
      if (JSON.stringify(page.people) === previous)
        page.people = [...filter.people];
    }
    for (const item of [homeState.value, remembered.value]) {
      if (item && JSON.stringify(item.filter.people) === previous)
        item.filter.people = [...filter.people];
    }
  }
  revision.value++;
}
export function connect() {
  const stream = new EventSource('/api/events');
  let timeout: number;
  stream.onmessage = (e) => {
    const list: Task[] = JSON.parse(e.data);
    if (state.tasks.length > list.length) {
      clearTimeout(timeout);
      timeout = window.setTimeout(() => refresh().catch(e => notify(e.message, 'error')), 150);
    }
    state.tasks = list;
  };
}
export function reportFilter(source: unknown, project: unknown) {
  const current = day(Date.now(), state.config.zone);
  const base = source === 'home' ? home : source === 'analytics' ? analytics : { ...filter, from: current, to: current, people: defaultPeople(state.config) };
  const copy = snapshot(base, '自定义', []).filter;
  if (typeof project === 'string' && project)
    copy.ids = [project];
  return copy;
}
export function useApp() {
  const route = hasInjectionContext() ? inject(routeLocationKey, null) : null;
  let scope = filter;
  if (route?.meta.statistics === 'analytics') {
    scope = analytics;
  }
  else if (route?.meta.statistics === 'dashboard') {
    scope = home;
  }
  return { state, filter: scope, post, refresh, save, notify };
}
