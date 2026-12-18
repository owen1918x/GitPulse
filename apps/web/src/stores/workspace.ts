import type { Filter, State, Task } from '@gitpulse/shared';
import {
  configSchema,
  day,

} from '@gitpulse/shared';
import { reactive, ref } from 'vue';
import { post } from '@/api/http';
import { notify } from '@/services/notify';

const initial = configSchema.parse({});
const state = reactive<State & { startup?: boolean }>({
  config: initial,
  projects: [],
  notes: [],
  reports: [],
  logs: [],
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
export const revision = ref(0);
export const ready = ref(false);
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
  if (first) {
    filter.from = filter.to = day(Date.now(), value.config.zone);
    if (value.config.me)
      filter.people = [value.config.me];
  }
  ready.value = true;
  revision.value++;
}
async function save() {
  const before = JSON.stringify(state.config);
  await post('/config', state.config);
  saved = before;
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
export function useApp() {
  return { state, filter, post, refresh, save, notify };
}
