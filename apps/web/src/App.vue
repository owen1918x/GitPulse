<script setup lang="ts">
import { onKeyStroke, useColorMode, useEventListener } from '@vueuse/core';
import { onMounted, onUnmounted, ref, watchEffect } from 'vue';
import { useRouter } from 'vue-router';
import { connect, ready, useApp } from '@/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Toaster,
} from '@/components/ui';
import QuestionHost from '@/components/ui/alert-dialog/QuestionHost.vue';
import AppShell from '@/layouts/AppShell.vue';
import ConnectionState from '@/layouts/ConnectionState.vue';
import {
  closePanel,
  density,
  desktop,
  desktopInfo,
  events,
  overlay,
  surface,
} from '@/layouts/desktop';
import QuickNote from '@/layouts/QuickNote.vue';
import TrayPanel from '@/layouts/TrayPanel.vue';
import { checkOnStart, focusUpdates } from '@/layouts/updateCheck';
import { useDiscovery } from '@/stores/discovery';

const { refresh, notify } = useApp();
const router = useRouter();
const discovery = useDiscovery();
const error = ref('');
const main = surface === 'main';
useColorMode();
watchEffect(() => {
  document.documentElement.dataset.density = density.value;
});
if (!main)
  document.documentElement.classList.add('floating');
async function start() {
  try {
    error.value = '';
    await refresh();
    if (surface !== 'quick')
      connect();
    if (main)
      void discovery.check();
  }
  catch (e) {
    error.value = String(e);
  }
}
onMounted(start);
if (main) {
  onMounted(() => {
    void checkOnStart(async () => {
      if (router.currentRoute.value.path !== '/settings' && await router.push('/settings'))
        return;
      focusUpdates.value = true;
    });
  });
}
if (desktop) {
  void desktop
    .getAppInfo()
    .then(v => (desktopInfo.value = v))
    .catch(e => notify(String(e), 'error'));
}
const off = desktop?.onNavigate?.(path => router.push(path));
onUnmounted(() => off?.());
if (!main) {
  useEventListener(window, 'focus', () => {
    if (ready.value)
      void refresh();
  });
  onKeyStroke('Escape', (e) => {
    if (!e.defaultPrevented && !document.querySelector('[data-slot=select-content]'))
      void closePanel();
  });
}
useEventListener(events, 'message', (e) => {
  if (e instanceof MessageEvent && e.data === 'note') {
    void refresh();
    if (main)
      notify('已保存工作记录');
  }
});
</script>

<template>
  <template v-if="main">
    <AppShell :error="error" @retry="start" />
    <QuestionHost />
    <Dialog :open="!!overlay" @update:open="!$event && (overlay = undefined)">
      <DialogContent
        class="floating-panel"
        :class="{ mini: overlay === 'tray' }"
        :show-close="false"
      >
        <DialogTitle class="sr-only">
          {{ overlay === 'tray' ? '托盘' : '快速记录' }}
        </DialogTitle>
        <DialogDescription class="sr-only">
          GitPulse 桌面工具
        </DialogDescription>
        <TrayPanel v-if="overlay === 'tray'" /><QuickNote v-else-if="overlay === 'quick'" />
      </DialogContent>
    </Dialog>
  </template>
  <template v-else>
    <div class="floating-panel" :class="{ 'native-tray': surface === 'tray' }">
      <ConnectionState v-if="error || !ready" :error="error" @retry="start" />
      <template v-else>
        <QuickNote v-if="surface === 'quick'" /><TrayPanel v-else />
      </template>
    </div>
    <Toaster close-button />
  </template>
</template>

<style>
:root.floating {
  background: transparent;
}
.floating-panel {
  border-radius: 18px;
  background: var(--paper);
  border: 1px solid var(--line);
  height: 100dvh;
  overflow: hidden;
  animation: pop 0.19s var(--ease-out);
}
.floating-panel.native-tray {
  animation: none;
}
.dialog.floating-panel {
  width: min(650px, 96vw);
  height: 320px;
  padding: 0;
  display: block;
}
.dialog.floating-panel.mini {
  width: 360px;
  height: 430px;
}
</style>
