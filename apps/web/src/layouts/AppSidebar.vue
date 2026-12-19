<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core';
import { Search } from 'lucide-vue-next';
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal, ContextMenuRoot, ContextMenuSeparator, ContextMenuTrigger } from 'reka-ui';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui';
import { useLifecycle } from '@/views/projects/composables/useLifecycle';
import { useProjects } from '@/views/projects/composables/useProjects';
import { density, sidebarWidth } from './desktop';
import { groups } from './navigation';

const props = defineProps<{ compact: boolean, mobile: boolean }>();
defineEmits<{ toggle: [], navigate: [], quick: [] }>();
const shortcut = navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K';
const nav = ref<HTMLElement>();
const cursor = ref<number>();
const route = useRoute();
const { state, post, notify } = useApp();
const resizing = ref(false);
const { pinned: frequent, reorder, pin, busy } = useLifecycle();
const { sync } = useProjects();
const router = useRouter();
const drag = ref('');
async function directory(id: string) {
  try {
    await post('/projects/directory', { id });
  }
  catch (error) {
    notify(error instanceof Error ? error.message : '无法打开本地目录', 'error');
  }
}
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
    <button
      v-if="!compact && !mobile"
      class="command-trigger"
      title="快捷操作"
      @click="$emit('quick')"
    >
      <Search />搜索命令<kbd class="desktop-key">{{ shortcut }}</kbd>
    </button>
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
              置顶项目
            </div>
            <div class="pinned">
              <ContextMenuRoot v-for="p in frequent" :key="p.id">
                <ContextMenuTrigger as-child>
                  <RouterLink
                    :title="p.path" draggable="true" :to="{ path: '/projects', query: { id: p.id } }" class="frequent" aria-current-value="false" @dragstart="drag = p.id"
                    @dragend="drag = ''"
                    @dragover.prevent
                    @drop.prevent="reorder(drag, p.id);drag = ''"
                    @click="$emit('navigate')"
                  ><b :style="{ background: p.color }" /><span class="ellipsis">{{
                    p.name
                  }}</span></RouterLink>
                </ContextMenuTrigger>
                <ContextMenuPortal>
                  <ContextMenuContent class="project-menu">
                    <ContextMenuItem @select="router.push({ path: '/projects', query: { id: p.id } })">
                      查看项目详情
                    </ContextMenuItem>
                    <ContextMenuItem :disabled="!p.enabled" @select="router.push({ path: '/analytics', query: { project: p.id } })">
                      查看统计分析
                    </ContextMenuItem>
                    <ContextMenuItem :disabled="!p.enabled" @select="router.push({ path: '/analytics', query: { project: p.id, commits: '1' } })">
                      查看提交记录
                    </ContextMenuItem>
                    <ContextMenuItem :disabled="!p.enabled" @select="router.push({ path: '/reports', query: { project: p.id, new: '1' } })">
                      生成项目报告
                    </ContextMenuItem>
                    <ContextMenuSeparator class="line" />
                    <ContextMenuItem v-if="state.desktop" @select="directory(p.id)">
                      打开项目目录
                    </ContextMenuItem>
                    <ContextMenuItem :disabled="!p.enabled" @select="sync(p.id)">
                      同步此项目
                    </ContextMenuItem>
                    <ContextMenuItem :disabled="busy" @select="pin(p)">
                      取消置顶
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenuPortal>
              </ContextMenuRoot>
            </div>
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
    :aria-valuenow="sidebarWidth"
    :aria-valuemin="176"
    :aria-valuemax="295"
    title="拖动调整导航栏宽度，双击或按 Home 重置"
    aria-orientation="vertical"
    tabindex="0"
    @pointerdown="
      resizing = true;
      ($event.currentTarget as HTMLElement).setPointerCapture($event.pointerId);
    "
    @pointermove="resizing && resize($event.clientX)"
    @lostpointercapture="resizing = false"
    @dblclick="sidebarWidth = 216"
    @keydown.home.prevent="sidebarWidth = 216"
    @keydown.left.prevent="resize(sidebarWidth - 16)"
    @keydown.right.prevent="resize(sidebarWidth + 16)"
  />
</template>

<style scoped>
.pinned {
  min-height: var(--nav-height);
  max-height: 26vh;
  overflow: auto;
  scrollbar-width: thin;
}
.project-menu {
  background: var(--raised);
  padding: 5px;
  min-width: 156px;
  border: 1px solid var(--edge);
  border-radius: 8px;
  box-shadow: var(--floating-shadow);
  z-index: 100;
  color: var(--ink);
  font-size: 13px;
}
.project-menu :deep([role='menuitem']) {
  border-radius: 4px;
  padding: 6px 10px;
  cursor: pointer;
}
.project-menu :deep([data-highlighted]) {
  background: var(--accent);
  outline: none;
}
.project-menu :deep([data-disabled]) {
  opacity: 0.5;
  cursor: default;
}
.line {
  border-top: 1px solid var(--line);
  margin: 4px;
}
@media (max-height: 670px) {
  .pinned {
    max-height: calc(2 * var(--nav-height) + 4px);
  }
}
</style>
