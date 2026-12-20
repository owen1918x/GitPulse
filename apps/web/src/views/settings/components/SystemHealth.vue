<script setup lang="ts">
import type { HealthReport } from '@/layouts/desktop';
import { ref, watch } from 'vue';
import { useApp } from '@/client';
import Disclosure from '@/components/ui/Disclosure.vue';
import { desktop } from '@/layouts/desktop';
import { availableVersion as available, focusUpdates } from '@/layouts/updateCheck';
import { usePreferences } from '../composables/usePreferences';
import UpdatePanel from './UpdatePanel.vue';

defineProps<{ shortcutDirty: boolean }>();
const { notify } = useApp();
const panel = ref<HTMLElement>();
watch([focusUpdates, panel], ([focus, el]) => {
  if (focus && el) {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center' });
    focusUpdates.value = false;
  }
}, { flush: 'post' });
const data = ref<HealthReport>();
const { dirty } = usePreferences();
watch(available, async (_, __, onCleanup) => {
  let cancelled = false;
  onCleanup(() => {
    cancelled = true;
  });
  if (data.value)
    data.value.autoInstall = false;
  try {
    const report = await desktop?.health?.();
    if (!cancelled)
      data.value = report;
  }
  catch {
    if (!cancelled)
      notify('无法读取更新状态，请重新打开系统设置', 'error');
  }
}, { immediate: true });
const sources = { service: '后台服务', renderer: '界面', gpu: '图形进程' };
const labels = {
  crash: '异常退出',
  unresponsive: '暂时无响应',
  recovered: '已恢复响应',
};
</script>

<template>
  <div v-if="data" ref="panel" class="health" tabindex="-1">
    <UpdatePanel :data="data" :dirty="dirty || shortcutDirty" />
    <Disclosure>
      <template #title>
        本机诊断 · {{ data.entries.length }} 条
      </template>
      <p v-if="!data.entries.length">
        暂无异常记录
      </p>
      <p v-for="(entry, i) in data.entries.slice().reverse()" :key="i">
        {{ new Date(entry.time).toLocaleString() }} · {{ sources[entry.source] }} ·
        {{ labels[entry.event] }}
      </p>
    </Disclosure>
  </div>
</template>

<style scoped>
.health {
  display: grid;
  gap: 12px;
  border-top: var(--hairline) solid var(--color-border);
  padding-top: 16px;
  font-size: 13px;
}
</style>
