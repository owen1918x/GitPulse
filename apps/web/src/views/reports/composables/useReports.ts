import type { DailyAppend, Filter, Report } from '@gitpulse/shared';
import type { InjectionKey } from 'vue';
import { day, defaultPeople, fullPeriod, templateFor } from '@gitpulse/shared';
import { computed, inject, provide, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useApp } from '@/client';
import { detailsHidden, isSettingsLink } from '@/layouts/desktop';
import { confirm as confirmAction } from '@/services/dialog';
import { reportFilter } from '@/stores/workspace';
import { useReportExport } from './useReportExport';
import { useSlackReview } from './useSlackReview';

interface PromptPreview { template: string, style: string, rules: string, material: string[] }
function createWorkspace() {
  const { state, filter, post, refresh, notify } = useApp();
  const route = useRoute();
  const router = useRouter();
  const id = ref(state.reports[0]?.id || '');
  const appendRequest = ref('');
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
  const aiSections = ref<PromptPreview>();
  const canInherit = ref('');
  const kind = ref('日报');
  const mode = ref('提交');
  const range = ref<Filter>({ ...filter });
  const inherit = ref('');
  const template = ref(templateFor(state.config, kind.value));
  const templatePicked = ref(false);
  function useDefaultTemplate() {
    template.value = templateFor(state.config, kind.value);
    templatePicked.value = false;
  }
  function pickTemplate(name: string) {
    template.value = name;
    templatePicked.value = name !== templateFor(state.config, kind.value);
  }
  const templatesFrom = ref('');
  function openTemplates() {
    templatesFrom.value = panel.value;
    panel.value = 'templates';
  }
  function closeTemplates() {
    panel.value = templatesFrom.value;
    templatesFrom.value = '';
    if (!templatePicked.value || !state.config.templates.some(t => t.name === template.value))
      useDefaultTemplate();
  }
  watch(kind, useDefaultTemplate);
  watch(
    [kind, mode, range, template],
    () => {
      aiSample.value = '';
      aiSections.value = undefined;
    },
    { deep: true },
  );
  function sample() {
    run(async () => {
      const input = () => ({ filter: range.value, kind: kind.value, template: template.value });
      const snapshot = JSON.stringify(input());
      const preview = await post<{ text: string, sections?: PromptPreview }>('/ai/preview', input());
      if (mode.value === 'AI' && JSON.stringify(input()) === snapshot) {
        aiSample.value = preview.text;
        aiSections.value = preview.sections;
      }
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
    to =>
      isSettingsLink(to)
      || !changed.value
      || confirmAction('当前报告中未保存的编辑内容将丢失。', '放弃报告修改？', '放弃修改', true),
  );
  const recent = computed(() => {
    const seen = new Set<string>();
    const search = query.value.trim().toLowerCase();
    return state.reports.filter((r) => {
      if (status.value === '待审核' && (r.delivery !== '待审核' || r.state === '已归档'))
        return false;
      if (status.value === '已发送' && r.delivery !== '已发送')
        return false;
      if (['已确认', '草稿', '已归档'].includes(status.value) && r.state !== status.value)
        return false;
      if (seen.has(r.series) || (search && ![r.title, r.body, r.manual, r.kind, r.filter.from, r.filter.to].some(field => field.toLowerCase().includes(search))))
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
    return true;
  }
  function loadReport(r: Report) {
    appendRequest.value = '';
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
  watch([current, panel, () => state.reports[0]], ([selected, activePanel, first]) => {
    if (activePanel)
      appendRequest.value = '';
    if (!selected && !activePanel && first)
      loadReport(first);
  });
  async function generate(base?: Report, daily = false) {
    const { project, source } = route.query;
    if (route.query.new && panel.value) {
      notify('请先完成当前操作，再生成报告。', 'info');
      return;
    }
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
    range.value = base ? JSON.parse(JSON.stringify(base.filter)) : reportFilter(source, project);
    kind.value = base?.kind || (range.value.from === range.value.to ? '日报' : '自定义');
    if (daily) {
      const today = day(Date.now(), state.config.zone);
      kind.value = '日报';
      range.value = { from: today, to: today, ids: [], people: defaultPeople(state.config), team: '', group: '', tag: '' };
    }
    inherit.value = base?.id || '';
    canInherit.value = inherit.value;
    useDefaultTemplate();
    aiSample.value = '';
    aiSections.value = undefined;
    panel.value = 'generate';
  }
  function align() {
    aiSample.value = '';
    aiSections.value = undefined;
    const start = range.value.from;
    if (!start || kind.value === '自定义')
      return;
    const [from, to] = kind.value === '日报' ? [start, start] : fullPeriod(start, kind.value);
    Object.assign(range.value, { from, to });
  }
  watch(
    () => route.query.report,
    async (target) => {
      if (typeof target !== 'string' || route.path !== '/reports')
        return;
      const report = state.reports.find(r => r.id === target);
      if (busy.value || panel.value) {
        notify('请先完成当前操作，再打开报告。', 'info');
      }
      else if (!report) {
        notify('找不到该报告版本。', 'warning');
      }
      else if (id.value === target || await open(report)) {
        query.value = '';
        status.value = '全部';
        detailsHidden.value = false;
        if (route.query.append === '1' && report.kind === '日报' && !changed.value)
          appendRequest.value = target;
      }
      if (route.path === '/reports' && route.query.report === target)
        await router.replace('/reports');
    },
    { immediate: true },
  );
  watch(
    () => route.query,
    (q) => {
      if (q.daily === '1') {
        if (busy.value || panel.value)
          notify('请先完成当前操作，再生成日报。', 'info');
        else void generate(undefined, true);
        void router.replace('/reports');
      }
      else if (q.slack || q.new) {
        if (q.new)
          generate();
        else delivery.slack();
        router.replace('/reports');
      }
      else if (q.templates === '1') {
        if (busy.value || (panel.value && panel.value !== 'templates'))
          notify('请先完成当前操作，再打开报告模板。', 'info');
        else if (!panel.value)
          openTemplates();
        void router.replace('/reports');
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
        template: mode.value === 'AI' ? template.value : undefined,
      });
      await refresh();
      loadReport(next);
      notify('已保存到本地');
    });
  }
  function appendDaily(input: DailyAppend) {
    const base = input.id;
    if (changed.value || id.value !== base)
      return;
    return run(async () => {
      const next = await post<Report>('/reports/daily-append', input);
      await refresh();
      if (id.value === base && !changed.value)
        loadReport(next);
      notify('已补入进展并另存草稿，原版本已保留');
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
    aiSections,
    canInherit,
    kind,
    mode,
    range,
    template,
    pickTemplate,
    openTemplates,
    closeTemplates,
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
    appendDaily,
    appendRequest,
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
