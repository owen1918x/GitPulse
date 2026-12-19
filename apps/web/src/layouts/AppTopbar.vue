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
import { Button } from '@/components/ui';
import {
  desktop,
  desktopInfo,
  detailsHidden,
  fileTreeHidden,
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
      <Button
        v-if="collapsed || mobile"
        variant="ghost"
        class="nav-trigger"
        title="展开导航栏"
        aria-label="展开导航栏"
        @click="$emit('toggle')"
      >
        <PanelLeft :size="16" />
      </Button>
      <Button
        v-if="collapsed || mobile"
        variant="ghost"
        class="shortcut-circle"
        title="快捷操作"
        aria-label="快捷操作"
        @click="$emit('quick')"
      >
        <Search :size="16" />
      </Button>
      <Button
        variant="ghost"
        class="history-btn"
        title="后退"
        aria-label="后退"
        @click="$router.back()"
      >
        <ArrowLeft :size="16" />
      </Button>
      <Button
        variant="ghost"
        class="history-btn"
        title="前进"
        aria-label="前进"
        @click="$router.forward()"
      >
        <ArrowRight :size="16" />
      </Button>
      <span class="appbar-title ellipsis">{{ route.meta.title || 'GitPulse' }}</span>
    </div>

    <span class="grow" />

    <div class="appbar-right">
      <Button
        variant="ghost"
        title="快速记录"
        aria-label="快速记录"
        @click="openQuick"
      >
        <NotebookPen :size="16" />
      </Button>
      <Button
        variant="ghost"
        :title="`切换主题 · ${{ auto: '跟随系统', light: '浅色', dark: '深色' }[theme]}`"
        aria-label="切换主题"
        @click="cycleTheme"
      >
        <Monitor v-if="theme === 'auto'" :size="16" />
        <Moon v-else-if="theme === 'dark'" :size="16" />
        <Sun v-else :size="16" />
      </Button>
      <NotificationList v-model="alerts" />
      <Button
        v-if="hasRightPane"
        variant="ghost"
        class="detail-btn"
        :title="isFilesRoute ? '切换项目文件树' : '切换详情面板'"
        :aria-label="isFilesRoute ? '切换项目文件树' : '切换详情面板'"
        :aria-pressed="rightPaneOpen"
        @click="toggleRightPane"
      >
        <PanelRight :size="16" />
      </Button>
    </div>
  </header>
</template>
