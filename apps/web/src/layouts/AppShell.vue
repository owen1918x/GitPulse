<script setup lang="ts">
import { onKeyStroke, useMediaQuery, useStorage } from '@vueuse/core';
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ready, useApp } from '@/client';
import { Toaster, TooltipProvider } from '@/components/ui';
import AppSidebar from './AppSidebar.vue';
import AppTopbar from './AppTopbar.vue';
import ConnectionState from './ConnectionState.vue';
import { sidebarWidth } from './desktop';
import QuickActions from './QuickActions.vue';
import StatusBar from './StatusBar.vue';

defineProps<{ error: string }>();
const emit = defineEmits<{ retry: [] }>();
const compact = useStorage('gp-compact', false);
const mobile = useMediaQuery('(max-width:800px)');
const actions = ref(false);
const drawer = ref(false);
watch(drawer, (visible) => {
  if (!mobile.value || actions.value)
    return;
  const button = visible
    ? document.querySelector<HTMLElement>('.sidebar nav [aria-current="page"]')
    : document.querySelector<HTMLElement>('.nav-trigger');
  button?.focus({ preventScroll: !visible });
}, { flush: 'post' });
const route = useRoute();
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
function toggle() {
  if (mobile.value)
    drawer.value = !drawer.value;
  else compact.value = !compact.value;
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
  if (document.querySelector('.overlay,[role=dialog],[role=alertdialog]') && !actions.value)
    return;
  drawer.value = false;
  actions.value = !actions.value;
});
</script>

<template>
  <div
    class="shell"
    :style="{ '--custom-rail': `${sidebarWidth}px` }"
    :class="{ narrow: compact && !mobile, drawer }"
  >
    <div v-if="drawer" class="shield scrim" @click="drawer = false" />
    <TooltipProvider :delay-duration="260">
      <AppSidebar :compact="compact && !mobile" :mobile="mobile" @quick="actions = true" @toggle="toggle" @navigate="drawer = false" />
    </TooltipProvider>
    <div class="workspace" :inert="drawer">
      <AppTopbar :compact="compact && !mobile" @toggle="toggle" @quick="actions = true" />
      <main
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
          <div v-else :key="route.path" class="route-frame">
            <component :is="Component" />
          </div>
        </RouterView>
      </main>
    </div>
    <StatusBar v-if="ready && !error" />
    <QuickActions v-model="actions" />
    <Toaster
      position="bottom-right"
      :visible-toasts="3"
      :duration="3800"
      close-button
      :offset="{ bottom: mobile ? 14 : 42, right: 16 }"
      :toast-options="{ closeButtonAriaLabel: '关闭提示' }"
      container-aria-label="操作提示"
    />
  </div>
</template>

<style scoped>
.scrim {
  background: var(--veil);
}
</style>
