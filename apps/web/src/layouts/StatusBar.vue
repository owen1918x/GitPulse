<script setup lang="ts">
import { FolderGit2, HardDrive, Keyboard, RefreshCw } from 'lucide-vue-next';
import { useApp } from '@/client';
import { useAiReadiness } from '@/services/aiReadiness';
import { useDiscovery } from '@/stores/discovery';
import { desktopInfo, openQuick } from './desktop';

import { useSyncStatus } from './useSyncStatus';

const { state, notify } = useApp();
const readiness = useAiReadiness();
const discovery = useDiscovery();
const { failed, syncing, syncStatus, sync, enabled } = useSyncStatus('status');
async function synchronize() {
  if (await sync(() => void discovery.check()))
    notify('已提交同步请求，可在任务中心查看');
}
</script>

<template>
  <footer class="status">
    <span><i />本地运行</span><RouterLink to="/projects"><FolderGit2 />{{ state.projects.length }} 个项目</RouterLink>
    <button
      title="同步 Git 数据"
      :class="{ danger: failed && !syncing }"
      :disabled="syncing || !enabled.length"
      @click="synchronize"
    >
      <RefreshCw :class="{ spin: syncing }" />{{ syncStatus }}
    </button>
    <RouterLink v-if="state.tasks.length" to="/tasks">{{ state.tasks.length }} 项任务</RouterLink>
    <div class="grow" />
    <RouterLink
      v-if="readiness.configured"
      :to="readiness.missing?.to ?? '/ai'"
      :class="{ warning: !readiness.ready }"
      :title="readiness.missing ? `${readiness.missing.label}：${readiness.missing.detail}` : undefined"
    >
      {{ readiness.ready ? 'AI 可用' : 'AI 需处理' }}
    </RouterLink>
    <button class="record" @click="openQuick">
      <Keyboard />快速记录
      <kbd v-if="desktopInfo?.shortcut">{{
        desktopInfo.shortcut
          .replace('CommandOrControl', desktopInfo.platform === 'darwin' ? '⌘' : 'Ctrl')
          .replaceAll('+', ' + ')
      }}</kbd>
    </button>
    <span><HardDrive />本地存储</span>
  </footer>
</template>

<style scoped>
.status {
  position: fixed;
  inset: auto 0 0;
  z-index: 19;
  height: var(--status);
  border-top: 1px solid var(--line);
  background: var(--side);
  display: flex;
  align-items: center;
  padding: 0 6px;
  color: var(--sub);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.status :is(button, a, span) {
  font-size: 11px;
  line-height: 14px;
  display: flex;
  gap: 7px;
  align-items: center;
  padding: 0 13px;
  border: 0;
  border-radius: 0;
  min-height: 0;
  background: none;
  color: inherit;
}
.status :is(button, a, span) + :is(button, a, span) {
  border-left: 1px solid var(--line);
}
.status .danger {
  color: var(--danger);
}
.status .warning {
  color: var(--caution);
}
.status :is(button, a) {
  height: 100%;
  outline-offset: -2px;
}
.record kbd {
  font: inherit;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.status :is(button, a):hover {
  background: var(--soft);
  color: var(--blue);
}
svg {
  width: 13px;
  height: 13px;
}
i {
  background: var(--green);
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
@media (max-width: 1000px) {
  .status :is(button, a, span) {
    padding-inline: 8px;
    gap: 4px;
  }
  .record kbd {
    display: none;
  }
}
@media (max-width: 800px) {
  .status {
    display: none;
  }
}
</style>
