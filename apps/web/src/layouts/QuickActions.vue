<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  FilePenLine,
  FolderGit2,
  FolderPlus,
  NotebookPen,
  PanelTopOpen,
  Search,
} from 'lucide-vue-next';
import { animateMini } from 'motion-v';
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui';
import { desktop, desktopInfo, openQuick, overlay } from './desktop';
import { groups } from './navigation';

const open = defineModel<boolean>({ required: true });
const query = ref('');
const current = ref(0);
const router = useRouter();
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
// Animate just the list's entrance. Keep the input and keyboard controls synchronous.
const vReveal = {
  mounted(el: HTMLElement) {
    if (!reduced.value) {
      animateMini(
        el,
        { opacity: [0, 1], transform: ['translateY(5px)', 'translateY(0)'] },
        { duration: 0.18, ease: 'easeOut' },
      );
    }
  },
};
const { state } = useApp();
const projects = computed(() => {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const project of state.projects) {
    if (names.has(project.name))
      duplicates.add(project.name);
    names.add(project.name);
  }
  return state.projects.map(p => ({
    title: p.name,
    path: `/projects?id=${encodeURIComponent(p.id)}`,
    icon: FolderGit2,
    section: '项目',
    detail: duplicates.has(p.name) ? p.path : '',
  }));
});
const results = computed(() => {
  const commands: { title: string, path: string, icon: typeof Search, section: string, detail?: string }[] = [
    { title: '快速记录', path: 'quick', icon: NotebookPen, section: '常用操作' },
    { title: '生成工作报告', path: '/reports?new=1', icon: FilePenLine, section: '常用操作' },
    { title: '打开托盘面板', path: 'tray', icon: PanelTopOpen, section: '常用操作' },
    { title: '添加项目', path: '/projects?scan=1', icon: FolderPlus, section: '常用操作' },
    { title: '新建工作记录', path: '/notes?new=1', icon: NotebookPen, section: '常用操作' },
    ...groups.flatMap(g =>
      g.links.map(([path, icon, title]) => ({ path, icon, title, section: '前往' })),
    ),
    ...projects.value,
  ];
  if (!query.value.trim()) {
    return [
      ...commands.filter(item =>
        ['quick', '/reports?new=1', 'tray', '/', '/projects'].includes(item.path),
      ),
      ...commands.filter(item => item.section === '项目').slice(0, 1),
    ];
  }
  const search = query.value.trim().toLowerCase();
  return commands.filter((item) => {
    const name = item.path === 'quick' ? '快速记录工作' : item.title;
    return (
      name.toLowerCase().includes(search)
      || item.detail?.toLowerCase().includes(search)
    );
  });
});
watch(open, () => {
  query.value = '';
  current.value = 0;
});
watch(query, () => {
  current.value = 0;
  document.getElementById('actions')?.scrollTo(0, 0);
});
watch(results, (items) => {
  if (current.value >= items.length)
    current.value = 0;
});
function step(event: KeyboardEvent, delta: number) {
  if (event.isComposing)
    return;
  event.preventDefault();
  const n = results.value.length;
  if (!n)
    return;
  current.value = (current.value + delta + n) % n;
  nextTick(() =>
    document.getElementById(`command-${current.value}`)?.scrollIntoView({ block: 'nearest' }),
  );
}
function submit(event: KeyboardEvent) {
  if (event.isComposing)
    return;
  event.preventDefault();
  go(current.value);
}
function go(index: number) {
  const item = results.value[index];
  if (!item)
    return;
  open.value = false;
  if (item.path === 'quick') {
    void nextTick(openQuick);
    return;
  }
  if (item.path === 'tray') {
    if (desktop) {
      void desktop.open('tray');
    }
    else {
      void nextTick(() => {
        overlay.value = 'tray';
      });
    }
    return;
  }
  void router.push(item.path);
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="palette" :show-close="false">
      <DialogTitle class="sr-only">
        快捷操作
      </DialogTitle>
      <DialogDescription class="sr-only">
        输入名称，使用方向键选择，按回车打开
      </DialogDescription>
      <div class="search">
        <Search :size="18" /><input
          v-model="query"
          aria-label="搜索页面与操作"
          placeholder="搜索命令、页面或项目…"
          role="combobox"
          aria-expanded="true"
          aria-controls="actions"
          :aria-activedescendant="results.length ? `command-${current}` : undefined"
          @keydown.down="step($event, 1)"
          @keydown.up="step($event, -1)"
          @keydown.enter="submit"
        ><button class="desktop-key" type="button" @click="open = false">
          Esc
        </button>
      </div>
      <div id="actions" v-reveal role="listbox" aria-label="快捷操作">
        <template v-for="(item, i) in results" :key="item.path">
          <small
            v-if="!query.trim() && (!i || results[i - 1].section !== item.section)"
            class="caption"
          >{{ item.section }}</small><button
            :id="`command-${i}`"
            role="option"
            :aria-selected="i === current"
            tabindex="-1"
            @pointermove="current = i"
            @click="go(i)"
          >
            <span class="glyph"><component :is="item.icon" /></span><span class="name ellipsis">{{ item.title
            }}<small
              v-if="item.detail"
              class="ellipsis"
              :title="item.detail"
            >{{ item.detail }}</small></span><span class="grow" /><small v-if="query.trim()">{{
              item.section === '前往' ? '页面' : item.section === '项目' ? '项目' : '操作'
            }}</small>
            <kbd v-if="item.path === 'quick' && desktopInfo?.shortcut" class="desktop-key">{{
              desktopInfo.shortcut.replace(
                'CommandOrControl',
                desktopInfo.platform === 'darwin' ? '⌘' : 'Ctrl',
              )
            }}</kbd>
          </button>
        </template>
      </div>
      <div v-if="!results.length" class="no-results" role="status">
        <strong>没有匹配的页面或操作</strong>
        <small>试试项目名称，或输入「工作」查找记录与报告。</small>
      </div>
      <div class="legend">
        <span class="pulse-logo"><Activity /></span>GitPulse<span class="grow" /><kbd
          class="desktop-key"
        ><ArrowUp /></kbd><kbd class="desktop-key"><ArrowDown /></kbd>选择
        <kbd class="desktop-key"><CornerDownLeft /></kbd>执行
      </div>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
:global(.dialog.palette) {
  width: min(580px, 92vw);
  top: clamp(24px, calc(50dvh - 260px), 22dvh);
  translate: -50% 0;
  display: flex;
  flex-direction: column;
  padding: 0;
  gap: 0;
  overflow: hidden;
}
.search,
.legend {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--sub);
  padding: 13px 20px;
  border-bottom: var(--hairline) solid var(--color-border);
  flex-shrink: 0;
}
.search input,
.search input:focus {
  border: 0;
  padding: 0;
  flex: 1;
  box-shadow: none !important;
  background: transparent;
  outline: none;
  font-size: 15px;
}
.search button {
  min-height: 22px;
}
#actions {
  max-height: min(408px, 56vh);
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  padding: 7px 9px;
}
.no-results {
  display: grid;
  gap: 6px;
  padding: 12px 32px 30px;
  font-size: 13px;
}
.no-results small,
#actions small {
  font-size: 12px;
  color: var(--sub);
}
.name {
  text-align: left;
}
.name small {
  display: block;
}
#actions button:has(.name small) {
  height: 54px;
}
#actions button {
  box-shadow: none;
}
:root[data-density='compact'] #actions button:not(:has(.name small)) {
  height: 34px;
}
.caption {
  display: block;
  padding: 9px 12px 4px;
}
button[role='option'] {
  width: 100%;
  border: none;
  justify-content: start;
  gap: 12px;
  height: 36px;
  background: transparent;
  font-size: var(--text-sm);
  border-radius: var(--menu-item-radius);
}
button[aria-selected='true'] {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text-emphasis);
}
.glyph {
  width: 20px;
  height: 20px;
  flex: none;
  display: grid;
  place-items: center;

  color: var(--app-color-icon-secondary);
}
[aria-selected='true'] .glyph {
  color: var(--app-color-icon-primary);
}
.legend {
  background: var(--side);
  border: 0;
  border-top: var(--hairline) solid var(--color-border);
  font-size: 12px;
  gap: 7px;
}
.legend .pulse-logo {
  width: 21px;
  height: 21px;
}
.legend svg {
  height: 14px;
  width: 14px;
}
</style>
