import type { InjectionKey } from 'vue';
import { configSchema, day } from '@gitpulse/shared';
import { computed, inject, provide, ref } from 'vue';
import { onBeforeRouteLeave, useRoute } from 'vue-router';
import { z } from 'zod';
import { useApp } from '@/client';
import { isSettingsLink, settingsLink } from '@/layouts/desktop';
import { confirm as confirmAction } from '@/services/dialog';

function buildPreferences(tabs: string[], scope?: 'settings' | 'tasks') {
  const { state, post, refresh, notify } = useApp();
  const route = useRoute();
  const isTasks = (scope ?? (route.path === '/tasks' ? 'tasks' : 'settings')) === 'tasks';
  const requested = isTasks ? route.query.tab : settingsLink.value.tab;
  const tab = ref(tabs.find(x => x === requested) || tabs[0]);
  const busy = ref(false);
  const c = ref(configSchema.parse(state.config));
  const zones = [...new Set([c.value.zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])];
  const defaults = configSchema.parse({});
  const options = [
    ['30', '近 30 天'],
    ['90', '近 90 天'],
    ['365', '近一年'],
    ['0', '全部历史'],
    ['date', '指定起始日期'],
  ];
  const range = ref(options.find(x => x[0] === c.value.since)?.[0] || 'date');
  const since = ref(range.value === 'date' ? c.value.since : day(Date.now(), c.value.zone));
  const props
    = isTasks
      ? (['syncLimit', 'auto', 'time', 'empty', 'syncEvery', 'autoAI', 'plans'] as const)
      : ([
          'zone',
          'syncLimit',
          'merges',
          'overrides',
          'includeBots',
          'rules',
          'defaultScope',
          'smart',
          'ignore',
          'bots',
          'since',
          'autoBackup',
          'retain',
        ] as const);
  const dirty = computed(() =>
    props.some((k) => {
      if (k === 'since')
        return (range.value === 'date' ? since.value : range.value) !== state.config.since;
      return JSON.stringify(c.value[k]) !== JSON.stringify(state.config[k]);
    }),
  );
  // The settings dialog lives outside the routed view and guards its own close.
  if (isTasks) {
    onBeforeRouteLeave(
      to =>
        isSettingsLink(to)
        || !dirty.value
        || confirmAction('离开后未保存的设置将丢失。', '放弃本次设置？', '放弃修改', true),
    );
  }
  function discard() {
    c.value = configSchema.parse(state.config);
    range.value = options.find(x => x[0] === c.value.since)?.[0] || 'date';
    since.value = range.value === 'date' ? c.value.since : day(Date.now(), c.value.zone);
  }
  function mergePrefs() {
    c.value.since = range.value === 'date' ? since.value : range.value;
    if (!c.value.auto)
      c.value.autoAI = false;
    const patch = Object.fromEntries(props.map(k => [k, c.value[k]]));
    return configSchema.parse({ ...state.config, ...patch });
  }
  async function perform(fn: () => Promise<void>) {
    if (busy.value)
      return;
    busy.value = true;
    try {
      await fn();
    }
    catch (e) {
      notify(
        e instanceof z.ZodError
          ? `请检查设置项 ${e.issues.map(x => x.path.join('.')).join('、')}`
          : String(e),
        'error',
      );
    }
    finally {
      busy.value = false;
    }
  }
  async function writeConfig(newConfig: typeof state.config) {
    await post('/config', newConfig);
    await refresh(true);
  }
  function save() {
    perform(async () => {
      if (
        !isTasks
        && range.value === 'date'
        && !z.iso.date().safeParse(since.value).success
      ) {
        throw new Error('请设置有效的索引起始日期');
      }
      const next = mergePrefs();
      const newGrant = isTasks && next.plans.some((p) => {
        const old = state.config.plans.find(x => x.id === p.id);
        return p.enabled && p.ai && (!old?.ai || !old.enabled || p.authorization !== old.authorization);
      });
      if (isTasks && (next.autoAI || newGrant) && !next.providers.some(p => p.id === next.provider && p.kind !== 'Cursor'))
        throw new Error('请先在 AI 管理中选择可调用的报告服务');
      if (
        (newGrant || (next.autoAI && !state.config.autoAI))
        && !(await confirmAction(
          '定时任务会使用已授权的项目数据调用所选 AI 服务，可能消耗模型额度。',
          '启用定时 AI 总结？',
          '允许并保存',
        ))
      ) {
        return;
      }
      await writeConfig(next);
      discard();
      notify('设置已保存');
    });
  }
  function startup() {
    perform(async () => {
      await post('/startup', !state.startup);
      await refresh();
      notify('启动设置已更新');
    });
  }
  function sync(rebuild = false, ids: string[] = []) {
    perform(async () => {
      if (
        rebuild
        && !(await confirmAction(
          '将按已保存的统计范围重建所有启用项目的索引。',
          '重建索引？',
          '重建索引',
        ))
      ) {
        return;
      }
      await post('/sync', { rebuild, ids });
      await refresh();
      notify('已提交任务');
    });
  }
  function task(id: string, action: string) {
    perform(async () => {
      await post('/task', { id, action });
      await refresh();
    });
  }
  return {
    dirty,
    discard,
    tabs,
    tab,
    state,
    c,
    zones,
    defaults,
    options,
    since,
    range,
    busy,
    perform,
    writeConfig,
    save,
    startup,
    sync,
    task,
  };
}
const key: InjectionKey<ReturnType<typeof buildPreferences>> = Symbol('preferences');
export function providePreferences(tabs: string[], scope?: 'settings' | 'tasks') {
  const context = buildPreferences(tabs, scope);
  provide(key, context);
  return context;
}
export function usePreferences() {
  const context = inject(key);
  if (!context)
    throw new Error('缺少页面设置上下文');
  return context;
}
