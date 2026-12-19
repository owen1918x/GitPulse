<script setup lang="ts">
import { useColorMode, useMediaQuery } from '@vueuse/core';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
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
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Button } from '@/components/ui';
import { desktop, desktopInfo, detailsHidden } from './desktop';
import NotificationList from './NotificationList.vue';

defineProps<{ compact: boolean }>();
defineEmits<{ toggle: [], quick: [] }>();
const theme = useColorMode({ emitAuto: true });
const route = useRoute();
const alerts = ref(false);
const mobile = useMediaQuery('(max-width:800px)');
const shortcut = navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K';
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
      class="nav-trigger"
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
    <Button v-if="compact || mobile" variant="ghost" class="shortcut" title="快捷操作" @click="$emit('quick')">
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
    <NotificationList v-model="alerts" />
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
