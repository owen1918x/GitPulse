<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useApp } from '@/client';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui';
import { density, sidebarWidth } from './desktop';
import { groups } from './navigation';

const props = defineProps<{ compact: boolean }>();
defineEmits<{ toggle: [], navigate: [] }>();
const nav = ref<HTMLElement>();
const cursor = ref<number>();
const route = useRoute();
const { state } = useApp();
const resizing = ref(false);
const frequent = computed(() =>
  state.projects
    .filter(p => p.enabled)
    .sort((a, b) => b.last - a.last)
    .slice(0, 3),
);
function resize(x: number) {
  sidebarWidth.value = Math.min(295, Math.max(176, x));
}
const errors = computed(() => state.projects.some(p => p.enabled && p.error));
function position() {
  cursor.value = nav.value?.querySelector<HTMLElement>('[aria-current=page]')?.offsetTop;
}
onMounted(position);
useResizeObserver(nav, position);
watch([() => route.path, frequent, density, () => props.compact], position, { flush: 'post' });
</script>

<template>
  <aside class="sidebar">
    <nav ref="nav" aria-label="主要导航">
      <div
        v-if="cursor !== undefined"
        class="nav-cursor"
        :style="{ transform: `translateY(${cursor}px)` }"
      />
      <template v-for="group in groups" :key="group.label">
        <template v-if="!group.label">
          <template v-if="frequent.length && !compact">
            <div class="group-label">
              常用项目
            </div>
            <RouterLink
              v-for="p in frequent"
              :key="p.id"
              :to="{ path: '/projects', query: { id: p.id } }"
              class="frequent"
              aria-current-value="false"
              @click="$emit('navigate')"
            ><b :style="{ background: p.color }" /><span class="ellipsis">{{
              p.name
            }}</span></RouterLink>
          </template>
          <div class="grow" />
        </template>
        <div v-else class="group-label">
          {{ group.label }}
        </div>
        <Tooltip v-for="[path, icon, title] in group.links" :key="path" :disabled="!compact">
          <TooltipTrigger as-child>
            <RouterLink :to="path" :aria-label="title" @click="$emit('navigate')">
              <component :is="icon" :size="17" /><span>{{ title }}</span>
              <i v-if="path === '/projects' && errors" title="项目同步异常" />
              <i v-if="path === '/tasks' && state.tasks.length" title="有进行中的任务" />
            </RouterLink>
          </TooltipTrigger><TooltipContent side="right" :side-offset="14">
            {{ title }}
          </TooltipContent>
        </Tooltip>
      </template>
    </nav>
    <div class="account">
      <RouterLink to="/people" class="profile" title="个人身份" @click="$emit('navigate')">
        <span class="avatar">{{ state.config.me.slice(0, 2).toUpperCase() || '我' }}</span>
        <div class="ellipsis">
          <strong>{{ state.config.me || '未设置身份' }}</strong><small>个人工作区</small>
        </div>
      </RouterLink>
      <RouterLink class="icon" title="系统偏好" to="/settings" @click="$emit('navigate')"><svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <path d="m7 9 5-5 5 5M7 15l5 5 5-5" /></svg></RouterLink>
    </div>
  </aside>
  <div
    v-if="!compact"
    class="rail-divider"
    role="separator"
    aria-label="导航栏宽度"
    aria-orientation="vertical"
    tabindex="0"
    @pointerdown="
      resizing = true;
      ($event.currentTarget as HTMLElement).setPointerCapture($event.pointerId);
    "
    @pointermove="resizing && resize($event.clientX)"
    @lostpointercapture="resizing = false"
    @dblclick="sidebarWidth = 216"
    @keydown.left.prevent="resize(sidebarWidth - 16)"
    @keydown.right.prevent="resize(sidebarWidth + 16)"
  />
</template>
