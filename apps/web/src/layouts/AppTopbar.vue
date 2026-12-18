<script setup lang="ts">
import { useColorMode, useMediaQuery } from '@vueuse/core';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  Minus,
  Monitor,
  Moon,
  PanelLeft,
  PanelRight,
  Search,
  Square,
  Sun,
  X,
} from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useApp } from '@/client';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import { useDiscovery } from '@/stores/discovery';
import { desktop, desktopInfo, detailsHidden } from './desktop';

defineProps<{ compact: boolean }>();
defineEmits<{ toggle: [], quick: [] }>();
const theme = useColorMode({ emitAuto: true });
const { state } = useApp();
const discovery = useDiscovery();
const route = useRoute();
const alerts = ref(false);
const mobile = useMediaQuery('(max-width:800px)');
const shortcut = navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K';
const pending = computed(() => [
  ...discovery.pending.map(p => [`${p.name} · 新项目待确认`, '/projects?scan=1']),
  ...state.projects
    .filter(p => p.error && p.enabled)
    .map(p => [`${p.name} · ${p.error}`, '/projects']),
  ...state.reports.filter(r => r.delivery === '待审核').map(r => [r.title, '/reports']),
  ...state.tasks.map(t => [`${t.name} · ${t.message}`, '/tasks']),
]);
watch(
  () => route.fullPath,
  () => {
    alerts.value = false;
  },
);

function cycle() {
  theme.value = theme.value === 'auto' ? 'light' : theme.value === 'light' ? 'dark' : 'auto';
}
</script>

<template>
  <header class="appbar" :class="{ mac: desktopInfo?.platform === 'darwin' }">
    <RouterLink to="/" class="brand"><span><Activity /></span>GitPulse</RouterLink>
    <Button
      variant="ghost"
      :title="mobile || compact ? '展开导航栏' : '切换导航栏'"
      @click="$emit('toggle')"
    >
      <PanelLeft />
    </Button>
    <Button variant="ghost" class="history-btn" title="后退" @click="$router.back()">
      <ArrowLeft />
    </Button>
    <Button variant="ghost" class="history-btn" title="前进" @click="$router.forward()">
      <ArrowRight />
    </Button>
    <span class="grow" />
    <Button variant="ghost" class="shortcut" title="快捷操作" @click="$emit('quick')">
      <Search /><span>搜索或执行命令</span><kbd>{{ shortcut }}</kbd>
    </Button>
    <Button
      v-if="
        ['/', '/projects', '/reports', '/people', '/analytics', '/tasks', '/notes', '/ai'].includes(
          route.path,
        )
      "
      variant="ghost"
      class="detail-btn"
      title="切换详情面板"
      :aria-pressed="!detailsHidden"
      @click="detailsHidden = !detailsHidden"
    >
      <PanelRight />
    </Button>
    <Button
      variant="ghost"
      :title="`切换主题 · ${{ auto: '跟随系统', light: '浅色', dark: '深色' }[theme]}`"
      @click="cycle"
    >
      <Monitor v-if="theme === 'auto'" /><Moon v-else-if="theme === 'dark'" /><Sun v-else />
    </Button>
    <Popover v-model:open="alerts">
      <PopoverTrigger as-child>
        <Button variant="ghost" title="通知">
          <Bell /><i v-if="pending.length" class="dot" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" class="notifications" aria-label="通知">
        <strong>通知</strong>
        <p v-if="!pending.length" class="muted">
          暂时没有待处理事项
        </p>
        <RouterLink v-for="([label, to], i) in pending" :key="i" :to="to" @click="alerts = false">{{
          label
        }}</RouterLink>
      </PopoverContent>
    </Popover>
    <div v-if="desktop && desktopInfo?.platform !== 'darwin'" class="window-buttons">
      <Button variant="ghost" title="最小化" @click="desktop.windowCommand('minimize')">
        <Minus />
      </Button>
      <Button variant="ghost" title="最大化或还原" @click="desktop.windowCommand('toggleMaximize')">
        <Square />
      </Button>
      <Button variant="ghost" title="关闭窗口" @click="desktop.windowCommand('close')">
        <X />
      </Button>
    </div>
  </header>
</template>

<style scoped>
.notifications {
  padding: 14px;
  min-width: min(268px, 90vw);
  max-height: 60vh;
  overflow: auto;
  overflow-wrap: anywhere;
}
.notifications a {
  padding: 8px;
  border-radius: 6px;
}
.notifications a:hover {
  background: var(--soft);
}
</style>
