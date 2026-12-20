<script setup lang="ts">
import {
  Activity,
  PanelLeft,
  RefreshCw,
  Search,
  Settings,
} from 'lucide-vue-next';
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from 'reka-ui';
import { computed, onBeforeUnmount, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useApp } from '@/client';
import { TooltipHint } from '@/components/ui';
import { useAiReadiness } from '@/services/aiReadiness';
import { useDiscovery } from '@/stores/discovery';
import { useLifecycle } from '@/views/projects/composables/useLifecycle';
import { useProjects } from '@/views/projects/composables/useProjects';
import { desktopInfo, modKey, settingsOpen, sidebarCollapsed, sidebarWidth } from './desktop';
import { groups } from './navigation';
import { useSyncStatus } from './useSyncStatus';

defineProps<{ collapsed: boolean, mobile: boolean }>();
const emit = defineEmits<{
  toggle: []
  navigate: []
  quick: []
  resizing: [value: boolean]
}>();

const shortcut = `${modKey} K`;
const { state, post, notify } = useApp();
const readiness = useAiReadiness();
const discovery = useDiscovery();
const { failed, syncing, syncStatus, sync, enabled: syncEnabled } = useSyncStatus('status');
const { pinned: frequent, reorder, pin, busy } = useLifecycle();
const { sync: syncOne } = useProjects();
const router = useRouter();
const drag = ref('');
const resizing = ref(false);
const handleReady = ref(false);
let hoverTimer: number | undefined;

const errors = computed(() => state.projects.some(p => p.enabled && p.error));

async function directory(id: string) {
  try {
    await post('/projects/directory', { id });
  }
  catch (error) {
    notify(error instanceof Error ? error.message : '无法打开本地目录', 'error');
  }
}

async function synchronizeAll() {
  if (await sync(() => void discovery.check()))
    notify('已提交同步请求，可在任务中心查看');
}

function resize(x: number) {
  const max = Math.min(520, Math.max(240, window.innerWidth - 240));
  if (x < 120) {
    sidebarCollapsed.value = true;
    resizing.value = false;
    emit('resizing', false);
    return;
  }
  sidebarWidth.value = Math.min(max, Math.max(240, Math.round(x)));
}

function onDividerEnter(e: PointerEvent) {
  if (e.pointerType !== 'mouse') {
    handleReady.value = true;
    return;
  }
  window.clearTimeout(hoverTimer);
  hoverTimer = window.setTimeout(() => {
    handleReady.value = true;
  }, 150);
}

function onDividerLeave() {
  window.clearTimeout(hoverTimer);
  handleReady.value = false;
}

function openSettings() {
  emit('navigate');
  settingsOpen.value = true;
}

onBeforeUnmount(() => {
  window.clearTimeout(hoverTimer);
});
</script>

<template>
  <aside
    class="sidebar app-shell-left-panel"
    :class="{ mac: desktopInfo?.platform === 'darwin' }"
    :aria-hidden="collapsed || undefined"
    :inert="collapsed"
  >
    <div class="sidebar-head">
      <RouterLink to="/" class="brand" @click="$emit('navigate')">
        <span class="pulse-logo"><Activity /></span>
        <span class="brand-name">GitPulse</span>
      </RouterLink>
      <TooltipHint label="切换导航栏" :shortcut="`${modKey} \\`">
        <button
          type="button"
          class="sidebar-collapse-btn"
          aria-label="切换导航栏"
          @click="$emit('toggle')"
        >
          <PanelLeft :size="16" />
        </button>
      </TooltipHint>
    </div>

    <button
      type="button"
      class="command-trigger"
      title="快捷操作"
      @click="$emit('quick')"
    >
      <Search :size="15" />
      <span>搜索命令</span>
      <kbd class="desktop-key">{{ shortcut }}</kbd>
    </button>

    <nav aria-label="主要导航" class="scrollbar-on-hover">
      <template v-for="group in groups" :key="group.label">
        <template v-if="!group.label">
          <template v-if="frequent.length">
            <div class="group-label">
              置顶项目
            </div>
            <div class="pinned">
              <ContextMenuRoot v-for="p in frequent" :key="p.id">
                <ContextMenuTrigger as-child>
                  <RouterLink
                    :title="p.path"
                    draggable="true"
                    :to="{ path: '/projects', query: { id: p.id } }"
                    class="frequent"
                    aria-current-value="false"
                    @dragstart="drag = p.id"
                    @dragend="drag = ''"
                    @dragover.prevent
                    @drop.prevent="reorder(drag, p.id); drag = ''"
                    @click="$emit('navigate')"
                  >
                    <b :style="{ background: p.color }" />
                    <span class="ellipsis">{{ p.name }}</span>
                  </RouterLink>
                </ContextMenuTrigger>
                <ContextMenuPortal>
                  <ContextMenuContent class="codex-menu project-menu">
                    <ContextMenuItem @select="router.push({ path: '/files', query: { project: p.id } })">
                      查看项目文件
                    </ContextMenuItem>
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
                    <ContextMenuSeparator class="menu-sep" />
                    <ContextMenuItem v-if="state.desktop" @select="directory(p.id)">
                      打开项目目录
                    </ContextMenuItem>
                    <ContextMenuItem :disabled="!p.enabled" @select="syncOne(p.id)">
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
        </template>
        <template v-else>
          <div class="group-label">
            {{ group.label }}
          </div>
          <RouterLink
            v-for="[path, icon, title] in group.links"
            :key="path"
            :to="path"
            :aria-label="title"
            @click="$emit('navigate')"
          >
            <component :is="icon" :size="16" />
            <span>{{ title }}</span>
            <i v-if="path === '/projects' && errors" title="项目同步异常" />
            <i v-if="path === '/tasks' && state.tasks.length" title="有进行中的任务" />
          </RouterLink>
        </template>
      </template>
    </nav>

    <div class="sidebar-status-capsule" aria-label="系统运行状态">
      <button
        type="button"
        class="capsule-item"
        title="同步 Git 数据"
        :class="{ danger: failed && !syncing, busy: syncing }"
        :disabled="syncing || !syncEnabled.length"
        @click="synchronizeAll"
      >
        <span class="status-dot" :class="{ syncing, failed: failed && !syncing }" />
        <RefreshCw :size="13" :class="{ spin: syncing }" />
        <span class="ellipsis">{{ syncStatus }}</span>
      </button>
      <RouterLink
        v-if="state.tasks.length"
        to="/tasks"
        class="capsule-pill"
        @click="$emit('navigate')"
      >
        {{ state.tasks.length }} 项任务
      </RouterLink>
      <RouterLink
        v-if="readiness.configured"
        :to="readiness.missing?.to ?? '/ai'"
        class="capsule-pill"
        :class="{ warning: !readiness.ready }"
        :title="readiness.missing ? `${readiness.missing.label}：${readiness.missing.detail}` : undefined"
        @click="$emit('navigate')"
      >
        {{ readiness.ready ? 'AI 可用' : 'AI 需处理' }}
      </RouterLink>
    </div>

    <div class="account">
      <RouterLink to="/people" class="profile" title="个人身份" @click="$emit('navigate')">
        <span class="avatar">{{ state.config.me.slice(0, 2).toUpperCase() || '我' }}</span>
        <div class="ellipsis">
          <strong>{{ state.config.me || '未设置身份' }}</strong>
          <small>{{ state.projects.length }} 个项目</small>
        </div>
      </RouterLink>
      <TooltipHint label="系统设置" side="top">
        <button
          type="button"
          class="account-settings-btn"
          aria-label="系统设置"
          @click="openSettings"
        >
          <Settings :size="16" />
        </button>
      </TooltipHint>
    </div>
  </aside>

  <div
    v-if="!collapsed && !mobile"
    class="rail-divider"
    :class="{ ready: handleReady || resizing }"
    role="separator"
    aria-label="导航栏宽度"
    :aria-valuenow="sidebarWidth"
    :aria-valuemin="240"
    :aria-valuemax="520"
    title="拖动调整导航栏宽度，拖至最左自动收起，双击或按 Home 重置"
    aria-orientation="vertical"
    tabindex="0"
    @pointerenter="onDividerEnter"
    @pointerleave="onDividerLeave"
    @pointerdown="
      resizing = true;
      emit('resizing', true);
      ($event.currentTarget as HTMLElement).setPointerCapture($event.pointerId);
    "
    @pointermove="resizing && resize($event.clientX)"
    @lostpointercapture="
      resizing = false;
      emit('resizing', false);
    "
    @dblclick="sidebarWidth = 260"
    @keydown.home.prevent="sidebarWidth = 260"
    @keydown.left.prevent="resize(sidebarWidth - 16)"
    @keydown.right.prevent="resize(sidebarWidth + 16)"
  />
</template>

<style scoped>
.pinned {
  max-height: 24vh;
  overflow: auto;
  scrollbar-width: thin;
}
.menu-sep {
  height: var(--hairline);
  background: var(--color-border);
  margin: 4px 6px;
}
@media (max-height: 670px) {
  .pinned {
    max-height: calc(2 * var(--nav-height) + 4px);
  }
}
</style>
