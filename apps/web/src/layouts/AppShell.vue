<script setup lang="ts">
import { onKeyStroke, useMediaQuery } from '@vueuse/core';
import { spring } from 'motion-v';
import { defineAsyncComponent, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ready, useApp } from '@/client';
import { Toaster, TooltipProvider } from '@/components/ui';
import AppSidebar from './AppSidebar.vue';
import AppTopbar from './AppTopbar.vue';
import ConnectionState from './ConnectionState.vue';
import { desktop, desktopInfo, fileTreeHidden, settingsOpen, sidebarCollapsed, sidebarWidth } from './desktop';
import QuickActions from './QuickActions.vue';

defineProps<{ error: string }>();
const emit = defineEmits<{ retry: [] }>();
const railSpring = String(spring({ keyframes: [0, 1], duration: 350, bounce: 0.1 }));
const SettingsDialog = defineAsyncComponent(() => import('@/views/settings/SettingsDialog.vue'));
const settingsLoaded = ref(settingsOpen.value);
watch(settingsOpen, (open) => {
  settingsLoaded.value ||= open;
});
const mobile = useMediaQuery('(max-width: 768px)');
const actions = ref(false);
const drawer = ref(false);
const resizing = ref(false);
const route = useRoute();

watch(drawer, (visible) => {
  if (!mobile.value || actions.value)
    return;
  const button = visible
    ? document.querySelector<HTMLElement>('.sidebar nav [aria-current="page"]')
    : document.querySelector<HTMLElement>('.nav-trigger');
  button?.focus({ preventScroll: !visible });
}, { flush: 'post' });

// Keep only the unmodified statistics pair. Drop both on the next navigation
// after an interaction so local search, dialogs and selected tabs reset as before.
const statisticsGeneration = ref(0);
let interacted = false;
function markInteraction() {
  interacted = true;
}
const { filter } = useApp();
watch(filter, () => {
  if (ready.value)
    markInteraction();
}, { deep: true, flush: 'sync' });
watch(() => route.path, () => {
  if (interacted)
    statisticsGeneration.value++;
  interacted = false;
});

function toggleSidebar() {
  if (mobile.value)
    drawer.value = !drawer.value;
  else
    sidebarCollapsed.value = !sidebarCollapsed.value;
}

watch(mobile, () => {
  drawer.value = false;
});
watch(
  [() => route.fullPath, () => route.meta.title],
  () => {
    drawer.value = false;
    window.scrollTo(0, 0);
    document.title = route.meta.title ? `${route.meta.title} · GitPulse` : 'GitPulse';
  },
  { immediate: true },
);

onKeyStroke('Escape', (event) => {
  if (event.defaultPrevented || document.querySelector('[role=dialog],[role=alertdialog]'))
    return;
  drawer.value = false;
});
onKeyStroke(['k', 'K'], (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.repeat)
    return;
  e.preventDefault();
  if (document.querySelector(':is(.overlay,[role=dialog],[role=alertdialog]):not([data-state=closed])') && !actions.value)
    return;
  drawer.value = false;
  actions.value = !actions.value;
});
onKeyStroke('\\', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.repeat)
    return;
  e.preventDefault();
  toggleSidebar();
});
onKeyStroke(['b', 'B'], (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.repeat || route.path !== '/files')
    return;
  e.preventDefault();
  fileTreeHidden.value = !fileTreeHidden.value;
});
</script>

<template>
  <div
    class="shell"
    data-app-shell-frame
    :data-app-shell-page-surface="desktop ? 'true' : undefined"
    :style="{ '--custom-rail': `${sidebarWidth}px`, '--rail-spring': railSpring }"
    :class="{
      collapsed: sidebarCollapsed && !mobile,
      drawer,
      resizing,
      mac: desktopInfo?.platform === 'darwin',
      win: !!desktop && desktopInfo?.platform !== 'darwin',
    }"
  >
    <div v-if="drawer" class="shield scrim" @click="drawer = false" />
    <TooltipProvider :delay-duration="260" ignore-non-keyboard-focus :disabled="mobile">
      <div class="shell-row" data-app-shell-workspace-row>
        <AppSidebar
          :collapsed="sidebarCollapsed && !mobile"
          :mobile="mobile"
          @quick="actions = true"
          @toggle="toggleSidebar"
          @navigate="drawer = false"
          @resizing="resizing = $event"
        />
        <div class="workspace" data-app-shell-surface-backing :inert="drawer">
          <AppTopbar
            :collapsed="sidebarCollapsed && !mobile"
            :mobile="mobile"
            @toggle="toggleSidebar"
            @quick="actions = true"
          />
          <main
            class="workspace-main scrollbar-on-hover"
            @pointerdown.capture="markInteraction"
            @keydown.capture="markInteraction"
            @input.capture="markInteraction"
            @click.capture="markInteraction"
          >
            <ConnectionState v-if="error || !ready" :error="error" @retry="emit('retry')" />
            <RouterView v-else v-slot="{ Component }">
              <KeepAlive v-if="route.meta.statistics" :key="statisticsGeneration" :max="2">
                <component :is="Component" :key="String(route.meta.statistics)" class="route-frame" />
              </KeepAlive>
              <component :is="Component" v-else class="route-frame" />
            </RouterView>
          </main>
        </div>
      </div>
    </TooltipProvider>
    <QuickActions v-model="actions" />
    <SettingsDialog v-if="settingsLoaded" />
    <Toaster close-button />
  </div>
</template>
