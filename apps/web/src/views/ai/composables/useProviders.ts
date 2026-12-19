import type { Config, Provider } from '@gitpulse/shared';
import type { Ref } from 'vue';
import { configSchema } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { confirm as confirmAction } from '@/services/dialog';

export function useProviders(tab: Ref<string>) {
  const { state, post, refresh, notify } = useApp();
  const c = ref(configSchema.parse(state.config));
  const serviceFields = [
    'providers',
    'provider',
    'promptProvider',
    'fallback',
    'aiLimit',
    'budget',
  ] as const;
  const sections: Record<string, readonly (keyof Config)[]> = {
    模型服务: serviceFields,
    数据与隐私: ['aiMode', 'aiIgnore', 'maxDiff'],
  };
  const dirty = computed(() =>
    Object.values(sections)
      .flat()
      .some(field => JSON.stringify(c.value[field]) !== JSON.stringify(state.config[field])),
  );
  async function commit(fields: readonly (keyof Config)[]) {
    const patch = Object.fromEntries(fields.map(k => [k, c.value[k]]));
    await post('/config', { ...state.config, ...patch });
    await refresh(true);
    const saved = configSchema.parse(state.config);
    Object.assign(c.value, Object.fromEntries(fields.map(k => [k, saved[k]])));
  }
  const key = ref('');
  const current = ref(c.value.provider || c.value.providers[0]?.id || '');
  const p = computed(
    () => c.value.providers.find(x => x.id === current.value) || c.value.providers[0],
  );
  const models = ref<string[]>([]);
  const detected = ref(state.agents);
  const detecting = ref(false);
  async function detect() {
    if (detecting.value)
      return;
    detecting.value = true;
    try {
      const data = await post<{ agents: string[] }>('/ai/detect');
      detected.value = data.agents;
      notify(`已检测到 ${data.agents.length} 个本机 Agent`);
    }
    finally {
      detecting.value = false;
    }
  }
  watch(current, () => {
    key.value = '';
    models.value = [];
  });
  watch(tab, () => {
    key.value = '';
  });
  async function canSwitch() {
    return !key.value || await confirmAction('切换服务会清空未保存的密钥。', '切换模型服务？', '切换', true);
  }
  async function switchProvider(id: string | number) {
    if (current.value !== id && await canSwitch())
      current.value = String(id);
  }
  async function add(kind: Provider['kind']) {
    if (!(await canSwitch()))
      return;
    const id = crypto.randomUUID();
    c.value.providers.push({
      name: kind === 'API' ? '兼容接口' : kind,
      kind,
      id,
      url: '',
      model: '',
      effort: '',
      temperature: 0.3,
      limit: 4096,
      timeout: 120,
    });
    current.value = id;
    if (!c.value.provider && kind !== 'Cursor')
      c.value.provider = id;
  }
  async function saveSettings() {
    await commit(sections[tab.value] ?? []);
    notify('已保存 AI 设置');
  }
  const assignmentFields = ['provider', 'promptProvider', 'fallback', 'aiLimit', 'budget'] as const;
  const assignmentsDirty = computed(() => assignmentFields.some(
    field => JSON.stringify(c.value[field]) !== JSON.stringify(state.config[field]),
  ));
  async function saveAssignments() {
    await commit(assignmentFields);
    notify('已保存任务分配');
  }
  /** The first usable service becomes the report service, so a fresh setup works without a second save. */
  function serviceCommit() {
    return !state.config.provider && c.value.provider === p.value?.id
      ? (['providers', 'provider'] as const)
      : (['providers'] as const);
  }
  async function persist() {
    const secret = key.value.trim();
    if (secret && p.value) {
      const id = p.value.id;
      const url = p.value.url;
      await commit(serviceCommit());
      if (
        current.value !== id
        || key.value.trim() !== secret
        || url !== p.value.url
        || state.config.providers.find(x => x.id === id)?.url !== url
      ) {
        throw new Error('服务或密钥已变化，请重新保存');
      }
      await post('/ai/secret', { id, secret });
      if (current.value === id && key.value.trim() === secret)
        key.value = '';
      await refresh();
    }
    else {
      await commit(serviceCommit());
    }
    notify('已保存服务');
  }
  async function remove() {
    const item = p.value;
    if (
      !item
      || !(await confirmAction(
        `将移除「${item.name}」及其密钥，此操作无法撤销。`,
        '移除模型服务？',
        '移除服务',
        true,
      ))
    ) {
      return;
    }
    if (state.keys.includes(item.id))
      await post('/ai/secret', { id: item.id, secret: '' });
    c.value.providers = c.value.providers.filter(x => x.id !== item.id);
    for (const field of ['provider', 'promptProvider', 'fallback'] as const) {
      if (c.value[field] === item.id)
        c.value[field] = '';
    }
    current.value = c.value.providers[0]?.id || '';
    await commit(serviceFields);
    notify('已移除模型服务');
  }
  async function loadModels() {
    const id = p.value.id;
    const loaded = await post<string[]>('/ai/models', { provider: p.value, secret: key.value });
    if (current.value !== id)
      return;
    models.value = loaded;
    notify(`已获取 ${models.value.length} 个模型`);
  }
  return {
    dirty,
    current,
    p,
    c,
    key,
    models,
    detected,
    add,
    switchProvider,
    detect,
    detecting,
    saveSettings,
    persist,
    saveAssignments,
    assignmentsDirty,
    remove,
    loadModels,
  };
}
