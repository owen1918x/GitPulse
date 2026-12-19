import type { Config } from '@gitpulse/shared';
import type { InjectionKey } from 'vue';
import { configSchema, defaultKinds, templateVariables } from '@gitpulse/shared';
import { computed, inject, provide, ref, watch } from 'vue';
import { useApp } from '@/client';
import { confirm as confirmAction, prompt as promptAction } from '@/services/dialog';
import { useModelRun } from '@/services/modelRun';

const fields = ['templates', 'template', 'kindTemplates', 'style', 'groupBy'] as const satisfies readonly (keyof Config)[];
interface Trial {
  text: string
  target: string
  token: string
  batches: number
}
function createTemplates() {
  const { state, post, refresh, notify, filter } = useApp();
  const c = ref(configSchema.parse(state.config));
  const selected = ref(c.value.template);
  const template = computed(
    () => c.value.templates.find(t => t.name === selected.value) || c.value.templates[0],
  );
  const draft = computed({
    get: () => template.value?.text ?? '',
    set: (text: string) => {
      if (template.value)
        template.value.text = text;
    },
  });
  const dirty = computed(() => fields.some(
    field => JSON.stringify(c.value[field]) !== JSON.stringify(state.config[field]),
  ));
  const saving = ref(false);
  async function save() {
    if (saving.value)
      return;
    saving.value = true;
    try {
      for (const t of c.value.templates) {
        const saved = state.config.templates.find(s => s.name === t.name);
        if (saved && saved.text !== t.text)
          t.history = [saved.text, ...saved.history];
      }
      const patch = Object.fromEntries(fields.map(k => [k, c.value[k]]));
      await post('/config', { ...state.config, ...patch });
      await refresh(true);
      c.value = configSchema.parse(state.config);
      notify('已保存报告模板');
    }
    finally {
      saving.value = false;
    }
  }
  async function create(blank: boolean) {
    const name = await promptAction(
      blank ? '新建模板' : '另存模板',
      blank ? '新建模板' : `${template.value?.name ?? ''} 副本`,
      value =>
        c.value.templates.some(t => t.name === value) ? '模板名称已存在，请换一个名称。' : '',
    );
    if (!name)
      return;
    c.value.templates.push({ name, text: blank ? '' : draft.value, history: [] });
    selected.value = name;
  }
  function defaultsUsing(name: string) {
    const kinds: string[] = defaultKinds.filter(k => c.value.kindTemplates[k] === name);
    return c.value.template === name ? [...kinds, '其他周期'] : kinds;
  }
  async function remove() {
    const t = template.value;
    if (!t || c.value.templates.length < 2)
      return;
    const plans = state.config.plans.filter(p => p.template === t.name).map(p => p.name);
    if (c.value.template === t.name) {
      notify('它是“其他周期”的默认模板，请先改选其他模板', 'warning');
      return;
    }
    const kinds = defaultsUsing(t.name);
    if (!(await confirmAction(
      [
        `将删除「${t.name}」及其历史版本。保存后生效。`,
        ...(kinds.length ? [`${kinds.join('、')}将改为跟随其他周期的默认模板。`] : []),
        ...(plans.length ? [`使用它的定时计划会暂停：${plans.join('、')}`] : []),
      ].join('\n'),
      '删除报告模板？',
      '删除',
      true,
    ))) {
      return;
    }
    c.value.templates = c.value.templates.filter(x => x !== t);
    for (const kind of defaultKinds) {
      if (c.value.kindTemplates[kind] === t.name)
        delete c.value.kindTemplates[kind];
    }
    selected.value = c.value.template;
  }

  const history = ref<string[]>([]);
  const request = ref('');
  const sample = ref('');
  const choices = computed(() => state.projects.filter(p => p.enabled && p.ai && !p.link));
  const date = ref(filter.to);
  const project = ref(choices.value[0]?.id || '');
  const trial = ref<Trial>();
  const writing = () => ({ style: c.value.style, groupBy: c.value.groupBy });
  const trialRequest = () => ({ project: project.value, date: date.value, draft: draft.value, ...writing() });
  const loading = ref(false);
  watch([date, project, draft, selected, () => c.value.style, () => c.value.groupBy], () => {
    trial.value = undefined;
  });
  watch(selected, () => {
    history.value = [];
  });
  async function previewTrial() {
    loading.value = true;
    trial.value = undefined;
    try {
      const input = trialRequest();
      const payload = await post<Trial>('/ai/trial', input);
      if (JSON.stringify(input) === JSON.stringify(trialRequest()))
        trial.value = payload;
    }
    finally {
      loading.value = false;
    }
  }

  const model = useModelRun();
  watch(selected, () => {
    model.result.value = '';
  });
  async function run(task: '试用' | '优化' | '风格' | '真实数据') {
    if (model.job.value)
      return;
    if (task === '真实数据') {
      if (!trial.value || !(await confirmAction(
        `确认将下方预览的输入发送至 ${trial.value.target} 试运行一次？`,
        '使用真实数据试运行？',
        '发送并试运行',
      ))) {
        return;
      }
      return model.run(task, { ...trialRequest(), token: trial.value.token });
    }
    if (task === '风格') {
      if (!sample.value || !(await confirmAction(
        '将所选报告正文的前 12,000 个字符提供给模板与风格服务？其中可能包含敏感信息。',
        '将报告交给模型？',
        '发送并提炼',
      ))) {
        return;
      }
      return model.run(task, { example: sample.value });
    }
    if (task === '试用')
      return model.run(task, { text: draft.value, ...writing() });
    if (!request.value.trim())
      return notify('请写下希望怎样调整', 'warning');
    const snapshot = request.value;
    const text = await model.run(task, {
      text: `现有模板：${draft.value}\n${history.value.slice(-4).join('\n')}\n本轮要求：${snapshot}`,
    });
    if (text !== undefined) {
      history.value.push(snapshot, text);
      if (request.value === snapshot)
        request.value = '';
    }
  }

  return {
    state,
    c,
    selected,
    template,
    draft,
    dirty,
    saving,
    save,
    create,
    remove,
    defaultsUsing,
    variables: templateVariables,
    history,
    request,
    sample,
    choices,
    date,
    project,
    trial,
    loading,
    previewTrial,
    job: model.job,
    mode: model.mode,
    result: model.result,
    stop: model.stop,
    run,
  };
}
const key: InjectionKey<ReturnType<typeof createTemplates>> = Symbol('report-templates');
export function provideReportTemplates() {
  const context = createTemplates();
  provide(key, context);
  return context;
}
export function useReportTemplates() {
  const context = inject(key);
  if (!context)
    throw new Error('缺少报告模板上下文');
  return context;
}
