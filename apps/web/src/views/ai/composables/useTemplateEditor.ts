import type { Config } from '@gitpulse/shared';
import type { Ref } from 'vue';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { prompt as promptAction } from '@/services/dialog';

export function useTemplateEditor(
  tab: Ref<string>,
  saveSettings: () => Promise<void>,
  c: Ref<Config>,
) {
  const { state, post, filter } = useApp();
  const history = ref<string[]>([]);
  const selected = ref(c.value.template);
  const template = computed(
    () => c.value.templates.find(t => t.name === selected.value) || c.value.templates[0],
  );
  const draft = ref(template.value.text);
  const request = ref('');
  const sample = ref('');
  const variables = ['author', 'startDate', 'endDate', 'projects', 'statistics', 'commits', 'diff'];
  const choices = computed(() => state.projects.filter(p => p.enabled && p.ai && !p.link));
  const date = ref(filter.to);
  const project = ref(choices.value[0]?.id || '');
  interface Trial {
    text: string
    target: string
    token: string
    batches: number
  }
  const trial = ref<Trial>();
  const trialRequest = () => ({ project: project.value, date: date.value, draft: draft.value });
  const loading = ref(false);
  watch([tab, date, project, draft, selected], () => {
    trial.value = undefined;
  });
  async function previewTrial() {
    loading.value = true;
    trial.value = undefined;
    try {
      const input = trialRequest();
      const payload = await post<Trial>('/ai/trial', input);
      if (tab.value === '提示词' && JSON.stringify(input) === JSON.stringify(trialRequest()))
        trial.value = payload;
    }
    finally {
      loading.value = false;
    }
  }
  const preview = computed(() =>
    draft.value.replace(
      /\{\{(\w+)\}\}/g,
      (_, s) =>
        (
          ({
            author: '示例成员',
            startDate: '2026-01-01',
            endDate: '2026-01-01',
            projects: '示例商城',
            statistics: '1 次提交，新增 12，删除 6',
            commits: '修复商品搜索结果分页',
            diff: '未提供',
          }) as Record<string, string>
        )[s] || '',
    ),
  );
  watch(selected, () => {
    draft.value = template.value.text;
    history.value = [];
  });
  async function copyTemplate(blank = false) {
    const name = await promptAction(
      blank ? '新建模板' : '另存模板',
      blank ? '新建模板' : `${template.value.name} 副本`,
      value =>
        c.value.templates.some(t => t.name === value) ? '模板名称已存在，请换一个名称。' : '',
    );
    if (!name)
      return;
    c.value.templates.push({ name, text: blank ? '' : draft.value, history: [] });
    selected.value = name;
  }
  async function storeTemplate() {
    const t = template.value;
    if (draft.value !== t.text) {
      t.history.unshift(t.text);
      t.text = draft.value;
    }
    c.value.template = t.name;
    await saveSettings();
  }
  return {
    selected,
    draft,
    variables,
    preview,
    template,
    history,
    choices,
    date,
    project,
    trial,
    trialRequest,
    loading,
    previewTrial,
    request,
    sample,
    copyTemplate,
    storeTemplate,
  };
}
