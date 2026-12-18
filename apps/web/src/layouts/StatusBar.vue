<script setup lang="ts">
import { useNow } from '@vueuse/core';
import { FolderGit2, HardDrive, Keyboard, RefreshCw } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { useDiscovery } from '@/stores/discovery';
import { desktopInfo, openQuick } from './desktop';

const { state, post, refresh, notify } = useApp();
const discovery = useDiscovery();
const now = useNow({ interval: 30000 });
const submitting = ref(false);
const syncing = computed(
  () => submitting.value || state.tasks.some(t => /^(?:同步|重建) /.test(t.name) && !t.paused),
);
const latest = computed(() => {
  if (syncing.value)
    return '同步中…';
  const time = Math.max(0, ...state.projects.filter(p => p.enabled).map(p => p.last));
  if (!time)
    return '同步数据';
  const m = Math.floor((now.value.getTime() - time) / 60000);
  return m < 1
    ? '刚刚同步'
    : m < 60
      ? `${m} 分钟前同步`
      : m < 1440
        ? `${Math.floor(m / 60)} 小时前同步`
        : `${Math.floor(m / 1440)} 天前同步`;
});
async function sync() {
  if (syncing.value)
    return;
  submitting.value = true;
  try {
    await post('/sync');
    void discovery.check();
    await refresh();
    notify('已提交同步请求，可在任务中心查看');
  }
  finally {
    submitting.value = false;
  }
}
</script>

<template>
  <footer class="status">
    <span><i />本地运行</span><RouterLink to="/projects"><FolderGit2 />{{ state.projects.length }} 个项目</RouterLink>
    <button
      title="同步 Git 数据"
      :disabled="syncing || !state.projects.some(p => p.enabled)"
      @click="sync"
    >
      <RefreshCw :class="{ spin: syncing }" />{{ latest }}
    </button>
    <RouterLink v-if="state.tasks.length" to="/tasks">{{ state.tasks.length }} 项任务</RouterLink>
    <div class="grow" /><RouterLink v-if="state.config.provider" to="/ai">AI 已配置</RouterLink>
    <button @click="openQuick">
      <Keyboard />快速记录
      {{
        desktopInfo?.shortcut
          .replace('CommandOrControl', desktopInfo.platform === 'darwin' ? '⌘' : 'Ctrl')
          .replaceAll('+', ' + ')
      }}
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
.status :is(button, a):hover {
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
@media (max-width: 800px) {
  .status {
    display: none;
  }
}
</style>
