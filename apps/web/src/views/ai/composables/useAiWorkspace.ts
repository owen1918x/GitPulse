import type { InjectionKey } from 'vue';
import { inject, provide, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useApp } from '@/client';
import { useModelRun } from '@/services/modelRun';
import { useProviders } from './useProviders';

function buildWorkspace() {
  const { state, notify } = useApp();
  const tabs = ['模型服务', '数据与隐私', '调用记录'];
  const route = useRoute();
  const tab = ref(tabs.find(name => name === route.query.tab) || tabs[0]);
  const providers = useProviders(tab);
  const { current, p, key } = providers;
  const model = useModelRun();
  watch([tab, current], () => {
    model.result.value = '';
  });
  async function testConnection() {
    if (!p.value)
      return;
    const text = await model.run('连接', { provider: p.value, secret: key.value });
    if (text !== undefined)
      notify('连接成功');
  }
  return { ...providers, ...model, state, tab, tabs, testConnection };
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
