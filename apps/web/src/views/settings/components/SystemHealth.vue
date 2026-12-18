<script setup lang="ts">
import type { HealthReport, UpdateAction } from '@/layouts/desktop';
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { useApp } from '@/client';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Switch } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import { desktop, desktopInfo } from '@/layouts/desktop';
import { autoCheck, availableVersion as available, checkForUpdate, checking } from '@/layouts/updateCheck';
import { confirm } from '@/services/dialog';
import { usePreferences } from '../composables/usePreferences';

defineProps<{ shortcutDirty: boolean }>();
const { notify } = useApp();
const data = ref<HealthReport>();
const { dirty } = usePreferences();
const active = ref<UpdateAction>();
const busy = computed(() => checking.value || !!active.value);
const installing = computed(() => active.value === 'install');
onBeforeRouteLeave(() => !installing.value);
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
const results = {
  'installed': '上次更新已成功安装',
  'rolled-back': '上次更新未通过启动检查，已回滚到原版本',
  'failed': '上次更新未完成，请重新检查更新或下载完整安装包',
};
const sources = { service: '后台服务', renderer: '界面', gpu: '图形进程' };
const labels = {
  crash: '异常退出',
  unresponsive: '暂时无响应',
  recovered: '已恢复响应',
};
async function update(action: UpdateAction) {
  if (busy.value || !desktop?.update)
    return;
  if (action === 'install' && !(await confirm(
    '请先保存所有窗口的工作。下载并校验通过后，GitPulse 将退出、安装更新并自动重启。',
    `安装 GitPulse ${available.value}？`,
    '安装并重启',
  ))) {
    return;
  }
  active.value = action;
  try {
    if (action === 'check') {
      if (await checkForUpdate() === '')
        notify('当前已是最新版本');
      return;
    }
    await desktop.update(action);
    if (action === 'download')
      notify('已校验安装包。请保存工作并退出应用后安装。');
  }
  catch (e) {
    notify(String(e), 'error');
  }
  finally {
    active.value = undefined;
  }
}
</script>

<template>
  <div v-if="data" class="health">
    <div class="toolbar">
      <strong class="grow">GitPulse {{ desktopInfo?.version }}</strong>
      <Button v-if="data.signedUpdates" variant="outline" :disabled="busy" @click="update('check')">
        {{ checking ? '正在检查…' : '检查更新' }}
      </Button>
      <Button v-else variant="outline" @click="update('releases')">
        GitHub 发行页 ↗
      </Button>
    </div>
    <label v-if="data.signedUpdates" class="setting">启动时检查更新（每天一次）<Switch v-model="autoCheck" aria-label="启动时检查更新" /></label>
    <p v-if="data.lastUpdate" class="muted">
      {{ results[data.lastUpdate] }}
    </p>
    <div v-if="available" class="toolbar">
      <span role="status" class="grow">发现新版本 {{ available }}</span>
      <Button variant="outline" :disabled="busy" @click="update('download')">
        {{ active === 'download' ? '正在下载并校验…' : '下载完整安装包' }}
      </Button>
      <Button v-if="data.autoInstall" :disabled="busy || dirty || shortcutDirty" @click="update('install')">
        更新并重启
      </Button>
    </div>
    <p v-if="available && data.autoInstall && (dirty || shortcutDirty)" class="muted">
      请先保存或撤销设置更改。
    </p>
    <Dialog :open="installing">
      <DialogContent :show-close="false" @escape-key-down.prevent @interact-outside.prevent>
        <DialogTitle>正在更新 GitPulse {{ available }}</DialogTitle>
        <DialogDescription>正在下载并校验更新，完成后将自动重启。请保持应用运行。</DialogDescription>
      </DialogContent>
    </Dialog>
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
  border-top: 1px solid var(--line);
  padding-top: 16px;
  font-size: 13px;
}
</style>
