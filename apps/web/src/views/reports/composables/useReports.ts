import type { Filter, Report } from '@gitpulse/shared';
import type { InjectionKey } from 'vue';
import { fullPeriod } from '@gitpulse/shared';
import { computed, inject, provide, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useApp } from '@/client';
import { confirm as confirmAction } from '@/services/dialog';
import { useReportExport } from './useReportExport';
import { useSlackReview } from './useSlackReview';

function createWorkspace() {
  const { state, filter, post, refresh, notify } = useApp();
  const route = useRoute();
  const router = useRouter();
  const id = ref(state.reports[0]?.id || '');
  const status = ref('全部');
  const query = ref('');
  const busy = ref(false);
  const tab = ref('预览');
  const body = ref('');
  const manual = ref('');
  const compare = ref('');
  const panel = ref('');
  const delivery = useSlackReview({ panel, id, run });
  const aiSample = ref('');
  const canInherit = ref('');
  const kind = ref('日报');
  const mode = ref('提交');
  const range = ref<Filter>({ ...filter });
  const inherit = ref('');
  watch(
    [kind, mode, range],
    () => {
      aiSample.value = '';
    },
    { deep: true },
  );
  function sample() {
    run(async () => {
      const input = () => ({ filter: range.value, kind: kind.value });
      const snapshot = JSON.stringify(input());
      const preview = await post<{ text: string }>('/ai/preview', input());
      if (mode.value === 'AI' && JSON.stringify(input()) === snapshot)
        aiSample.value = preview.text;
    });
  }
  const current = computed(() => state.reports.find(r => r.id === id.value));
  const versions = computed(() =>
    state.reports
      .filter(r => r.series === current.value?.series)
      .sort((a, b) => b.version - a.version),
  );
  const changed = computed(
    () =>
      current.value && (body.value !== current.value.body || manual.value !== current.value.manual),
  );
  onBeforeRouteLeave(
    () =>
      !changed.value
      || confirmAction('当前报告中未保存的编辑内容将丢失。', '放弃报告修改？', '放弃修改', true),
  );
  const recent = computed(() => {
    const seen = new Set<string>();
    return state.reports.filter((r) => {
      if (status.value === '待审核' && (r.delivery !== '待审核' || r.state === '已归档'))
        return false;
      if (status.value === '已发送' && r.delivery !== '已发送')
        return false;
      if (status.value === '已确认' && r.state !== '已确认')
        return false;
      if (![r.title, r.body, r.manual].join(' ').includes(query.value) || seen.has(r.series))
        return false;
      seen.add(r.series);
      return true;
    });
  });
  async function open(r: Report) {
    if (
      changed.value
      && !(await confirmAction(
        '当前报告中未保存的编辑内容将丢失。',
        '放弃报告修改？',
        '放弃修改',
        true,
      ))
    ) {
      return;
    }
    loadReport(r);
  }
  function loadReport(r: Report) {
    id.value = r.id;
    panel.value = '';
    tab.value = '预览';
    delivery.review.value = undefined;
    body.value = r.body;
    manual.value = r.manual;
    compare.value = versions.value.find(v => v.id !== r.id)?.id || '';
  }
  if (current.value)
    loadReport(current.value);
  async function generate(base?: Report) {
    if (busy.value)
      return;
    if (
      changed.value
      && !(await confirmAction(
        '当前报告中未保存的编辑内容将丢失。',
        '放弃报告修改？',
        '放弃修改',
        true,
      ))
    ) {
      return;
    }
    if (changed.value && current.value)
      loadReport(current.value);
    range.value = { ...(base?.filter || filter) };
    kind.value = base?.kind || (filter.from === filter.to ? '日报' : '自定义');
    inherit.value = base?.id || '';
    canInherit.value = inherit.value;
    aiSample.value = '';
    panel.value = 'generate';
  }
  function align() {
    aiSample.value = '';
    const start = range.value.from;
    if (!start || kind.value === '自定义')
      return;
    const [from, to] = kind.value === '日报' ? [start, start] : fullPeriod(start, kind.value);
    Object.assign(range.value, { from, to });
  }
  watch(
    () => route.query,
    (q) => {
      if (q.slack || q.new) {
        if (q.new)
          generate();
        else delivery.slack();
        router.replace('/reports');
      }
    },
    { immediate: true },
  );
  async function run(fn: () => Promise<void>) {
    if (busy.value)
      return;
    busy.value = true;
    try {
      await fn();
    }
    catch (e) {
      notify(String(e), 'error');
    }
    finally {
      busy.value = false;
    }
  }
  async function create() {
    if (
      changed.value
      && !(await confirmAction('生成报告会替换当前编辑内容。', '生成新报告？', '替换并生成', true))
    ) {
      return;
    }
    return run(async () => {
      const next = await post<Report>('/reports/generate', {
        filter: range.value,
        kind: kind.value,
        mode: mode.value,
        inherit: inherit.value || undefined,
      });
      await refresh();
      loadReport(next);
      notify('已保存到本地');
    });
  }
  function edit() {
    return run(async () => {
      const next = await post<Report>('/reports/edit', {
        id: id.value,
        body: body.value,
        manual: manual.value,
      });
      await refresh();
      loadReport(next);
      notify('已保存为新版本');
    });
  }
  function transition(next: string) {
    return run(async () => {
      await post('/reports/state', { id: id.value, state: next });
      await refresh();
      notify('本地状态已更新，未触发发送');
    });
  }
  const exportActions = useReportExport({ body, manual, compare, versions, current, run });
  return {
    state,
    status,
    query,
    busy,
    tab,
    body,
    manual,
    compare,
    panel,
    ...delivery,
    aiSample,
    canInherit,
    kind,
    mode,
    range,
    inherit,
    current,
    versions,
    changed,
    recent,
    open,
    generate,
    align,
    create,
    edit,
    transition,
    sample,
    id,
    ...exportActions,
  };
}
const key: InjectionKey<ReturnType<typeof createWorkspace>> = Symbol('reports');
export function provideReports() {
  const context = createWorkspace();
  provide(key, context);
  return context;
}
export function useReports() {
  const context = inject(key);
  if (!context)
    throw new Error('报告组件需要报告工作区');
  return context;
}
