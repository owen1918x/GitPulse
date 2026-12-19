import type { InjectionKey } from 'vue';
import { inject, onBeforeUnmount, provide, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useApp } from '@/client';
import { confirm as confirmAction } from '@/services/dialog';
import { useProviders } from './useProviders';
import { useTemplateEditor } from './useTemplateEditor';

function buildWorkspace() {
  const { state, post, notify, refresh } = useApp();
  const tabs = ['模型服务', '输入与授权', '提示词', '写作偏好', '调用记录'];
  const route = useRoute();
  const tab = ref(tabs.find(name => name === route.query.tab) || tabs[0]);
  const providers = useProviders(tab);
  const editor = useTemplateEditor(tab, providers.saveSettings, providers.c);
  const { current, p, persist } = providers;
  const { trial, trialRequest, sample, request, draft, history, selected } = editor;
  const job = ref('');
  const result = ref('');
  const mode = ref('');
  watch([tab, current, selected], () => {
    result.value = '';
  });
  let disposed = false;
  let preparing = false;
  let timer: ReturnType<typeof setInterval>;
  async function stop() {
    if (preparing) {
      job.value = '';
      return;
    }
    if (job.value)
      await post('/ai/status', { id: job.value, stop: true });
  }
  onBeforeUnmount(() => {
    disposed = true;
    clearInterval(timer);
    void stop().catch(() => notify('未能取消模型任务', 'warning'));
  });
  async function run(task: string) {
    if (job.value || preparing)
      return;
    if (
      task === '真实数据'
      && (!trial.value
        || !(await confirmAction(
          `确认将下方预览的输入发送至 ${trial.value.target} 试运行一次？`,
          '使用真实数据试运行？',
          '发送并试运行',
        )))
    ) {
      return;
    }
    if (
      task === '风格'
      && (!sample.value
        || !(await confirmAction(
          '将所选报告正文的前 12,000 个字符提供给提示词服务？其中可能包含敏感信息。',
          '将报告交给提示词服务？',
          '发送并提炼',
        )))
    ) {
      return;
    }
    if (task === '优化' && !request.value.trim())
      return notify('请写下希望改进的内容', 'warning');
    const text
      = task === '优化'
        ? `现有模板：${draft.value}\n${history.value.slice(-4).join('\n')}\n本轮要求：${
          request.value
        }`
        : task === '试用'
          ? draft.value
          : '';
    const requestSnapshot = request.value;
    const id = crypto.randomUUID();
    job.value = id;
    mode.value = task;
    result.value = '';
    try {
      if (task === '连接') {
        preparing = true;
        await persist();
        preparing = false;
        if (disposed || job.value !== id)
          return;
      }
      timer = setInterval(async () => {
        const r = await post<{ text: string }>('/ai/status', { id, stop: false }).catch(() => null);
        if (job.value === id && r?.text)
          result.value = r.text;
      }, 600);
      const r = await post<{ text: string }>('/ai/run', {
        task,
        id,
        text,
        service: p.value?.id,
        example: sample.value,
        ...(task === '真实数据' ? { ...trialRequest(), token: trial.value?.token } : {}),
      });
      result.value = r.text;
      if (task === '优化') {
        history.value.push(requestSnapshot, r.text);
        if (request.value === requestSnapshot)
          request.value = '';
      }
      if (task === '连接')
        notify('连接成功');
    }
    finally {
      preparing = false;
      clearInterval(timer);
      job.value = '';
      await refresh();
    }
  }
  return { ...providers, ...editor, state, tab, tabs, job, mode, result, run, stop };
}
const key: InjectionKey<ReturnType<typeof buildWorkspace>> = Symbol('ai-workspace');
export function provideAiWorkspace() {
  const context = buildWorkspace();
  provide(key, context);
  return context;
}
export function useAiWorkspace() {
  const context = inject(key);
  if (!context)
    throw new Error('缺少 AI 页面上下文');
  return context;
}
