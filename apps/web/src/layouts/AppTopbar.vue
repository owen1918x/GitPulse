<script setup lang="ts">
import { useColorMode } from '@vueuse/core';
import {
  ArrowLeft,
  ArrowRight,
  Monitor,
  Moon,
  NotebookPen,
  PanelLeft,
  PanelRight,
  Search,
  Sun,
} from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Button, TooltipHint } from '@/components/ui';
import {
  desktop,
  desktopInfo,
  detailsHidden,
  fileTreeHidden,
  modKey,
  openQuick,
} from './desktop';
import NotificationList from './NotificationList.vue';

defineProps<{ collapsed: boolean, mobile: boolean }>();
defineEmits<{ toggle: [], quick: [] }>();

const theme = useColorMode({ emitAuto: true });
const route = useRoute();
const alerts = ref(false);

watch(
  () => route.fullPath,
  () => {
    alerts.value = false;
  },
);

const isFilesRoute = computed(() => route.path === '/files');
const hasRightPane = computed(() =>
  ['/', '/projects', '/files', '/reports', '/people', '/analytics', '/tasks', '/notes', '/ai'].includes(
    route.path,
  ),
);
const rightPaneOpen = computed(() =>
  isFilesRoute.value ? !fileTreeHidden.value : !detailsHidden.value,
);

function toggleRightPane() {
  if (isFilesRoute.value)
    fileTreeHidden.value = !fileTreeHidden.value;
  else
    detailsHidden.value = !detailsHidden.value;
}

function cycleTheme() {
  theme.value = theme.value === 'auto' ? 'light' : theme.value === 'light' ? 'dark' : 'auto';
}
</script>

<template>
  <header
    class="appbar"
    data-app-shell-header-toolbar
    :class="{
      'mac-safe': (collapsed || mobile) && desktopInfo?.platform === 'darwin',
      'win-safe': !!desktop && desktopInfo?.platform !== 'darwin',
    }"
  >
    <div class="appbar-left">
      <TooltipHint v-if="collapsed || mobile" label="展开导航栏" :shortcut="`${modKey} \\`">
        <Button variant="ghost" uniform class="nav-trigger" aria-label="展开导航栏" @click="$emit('toggle')">
          <PanelLeft :size="16" />
        </Button>
      </TooltipHint>
      <TooltipHint v-if="collapsed || mobile" label="快捷操作" :shortcut="`${modKey} K`">
        <Button variant="ghost" uniform class="shortcut-circle" aria-label="快捷操作" @click="$emit('quick')">
          <Search :size="16" />
        </Button>
      </TooltipHint>
      <TooltipHint label="后退">
        <Button variant="ghost" uniform class="history-btn" aria-label="后退" @click="$router.back()">
          <ArrowLeft :size="16" />
        </Button>
      </TooltipHint>
      <TooltipHint label="前进">
        <Button variant="ghost" uniform class="history-btn" aria-label="前进" @click="$router.forward()">
          <ArrowRight :size="16" />
        </Button>
      </TooltipHint>
      <span class="appbar-title ellipsis">{{ route.meta.title || 'GitPulse' }}</span>
    </div>

    <span class="grow" />

    <div class="appbar-right">
      <TooltipHint label="快速记录">
        <Button variant="ghost" uniform aria-label="快速记录" @click="openQuick">
          <NotebookPen :size="16" />
        </Button>
      </TooltipHint>
      <TooltipHint :label="`切换主题 · ${{ auto: '跟随系统', light: '浅色', dark: '深色' }[theme]}`">
        <Button variant="ghost" uniform aria-label="切换主题" @click="cycleTheme">
          <Monitor v-if="theme === 'auto'" :size="16" />
          <Moon v-else-if="theme === 'dark'" :size="16" />
          <Sun v-else :size="16" />
        </Button>
      </TooltipHint>
      <NotificationList v-model="alerts" />
      <TooltipHint
        v-if="hasRightPane"
        :label="isFilesRoute ? '切换项目文件树' : '切换详情面板'"
        :shortcut="isFilesRoute ? `${modKey} B` : undefined"
      >
        <Button
          variant="ghost" uniform
          :class="{ 'detail-btn': !isFilesRoute }"
          :aria-label="isFilesRoute ? '切换项目文件树' : '切换详情面板'"
          :aria-pressed="rightPaneOpen"
          @click="toggleRightPane"
        >
          <PanelRight :size="16" />
        </Button>
      </TooltipHint>
    </div>
  </header>
</template>
