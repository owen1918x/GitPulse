<script setup lang="ts">
import { onKeyStroke, useMediaQuery, useStorage } from '@vueuse/core';
import { LoaderCircle } from 'lucide-vue-next';
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ready } from '@/client';
import { Button, Toaster, TooltipProvider } from '@/components/ui';
import AppSidebar from './AppSidebar.vue';
import AppTopbar from './AppTopbar.vue';
import { sidebarWidth } from './desktop';
import QuickActions from './QuickActions.vue';
import StatusBar from './StatusBar.vue';

defineProps<{ error: string }>();
const emit = defineEmits<{ retry: [] }>();
const compact = useStorage('gp-compact', false);
const mobile = useMediaQuery('(max-width:800px)');
const drawer = ref(false);
const actions = ref(false);
const route = useRoute();
function toggle() {
  if (mobile.value)
    drawer.value = !drawer.value;
  else compact.value = !compact.value;
}
watch(mobile, () => {
  drawer.value = false;
});
watch(
  () => route.fullPath,
  () => {
    drawer.value = false;
    window.scrollTo(0, 0);
    document.title = `${route.meta.title} · GitPulse`;
  },
  { immediate: true },
);
onKeyStroke('Escape', () => {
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
      <AppSidebar :compact="compact && !mobile" @toggle="toggle" @navigate="drawer = false" />
    </TooltipProvider>
    <div class="workspace" :inert="drawer">
      <AppTopbar :compact="compact && !mobile" @toggle="toggle" @quick="actions = true" />
      <main>
        <section v-if="error" role="alert" class="panel">
          {{ error }} <Button variant="outline" @click="emit('retry')">
            重试
          </Button>
        </section>
        <div v-else-if="!ready" class="empty">
          <LoaderCircle class="spin" />正在连接本地服务
        </div>
        <div v-else :key="route.path" class="route-frame">
          <RouterView />
        </div>
      </main>
    </div>
    <StatusBar />
    <QuickActions v-model="actions" />
    <Toaster
      position="bottom-right"
      :visible-toasts="3"
      :duration="3800"
      close-button
      :offset="24"
      :toast-options="{ closeButtonAriaLabel: '关闭提示' }"
      container-aria-label="操作提示"
    />
  </div>
</template>

<style scoped>
.scrim {
  background: #0f172a55;
}
</style>
