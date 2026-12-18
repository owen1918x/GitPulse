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
    if (!reduced.value)
      animateMini(el, { opacity: [0, 1], transform: ['translateY(5px)', 'translateY(0)'] }, { duration: 0.18, ease: 'easeOut' });
  },
};
const { state } = useApp();
const results = computed(() => {
  const commands = [
    { title: '快速记录', path: 'quick', icon: NotebookPen, section: '常用操作' },
    { title: '生成工作报告', path: '/reports?new=1', icon: FilePenLine, section: '常用操作' },
    { title: '打开托盘面板', path: 'tray', icon: PanelTopOpen, section: '常用操作' },
    { title: '添加项目', path: '/projects?scan=1', icon: FolderPlus, section: '常用操作' },
    { title: '新建工作记录', path: '/notes?new=1', icon: NotebookPen, section: '常用操作' },
    ...groups.flatMap(g =>
      g.links.map(([path, icon, title]) => ({ path, icon, title, section: '前往' })),
    ),
    ...state.projects.map(p => ({
      title: p.name,
      path: `/projects?id=${encodeURIComponent(p.id)}`,
      icon: FolderGit2,
      section: '项目',
    })),
  ];
  if (!query.value.trim()) {
    return [
      ...commands.filter(item =>
        ['quick', '/reports?new=1', 'tray', '/', '/projects'].includes(item.path),
      ),
      ...commands.filter(item => item.section === '项目').slice(0, 1),
    ];
  }
  return commands.filter(item =>
    (item.title + (item.path === 'quick' ? '工作' : ''))
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  );
});
watch(open, () => {
  query.value = '';
  current.value = 0;
});
watch(query, () => {
  current.value = 0;
  document.getElementById('actions')?.scrollTo(0, 0);
});
function step(delta: number) {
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
      <label><Search :size="18" /><input
        v-model="query"
        aria-label="搜索页面与操作"
        placeholder="搜索命令、页面或项目…"
        role="combobox"
        aria-expanded="true"
        aria-controls="actions"
        :aria-activedescendant="results.length ? `command-${current}` : undefined"
        @keydown.down.prevent="step(1)"
        @keydown.up.prevent="step(-1)"
        @keydown.enter="submit"
      ><button class="desktop-key" type="button" @click="open = false">Esc</button></label>
      <div id="actions" v-reveal role="listbox">
        <template v-for="(item, i) in results" :key="item.path">
          <small v-if="!i || results[i - 1].section !== item.section" class="caption">{{
            item.section
          }}</small><button
            :id="`command-${i}`"
            role="option"
            :aria-selected="i === current"
            tabindex="-1"
            @pointermove="current = i"
            @click="go(i)"
          >
            <span class="glyph"><component :is="item.icon" /></span><span class="ellipsis">{{ item.title }}</span><span class="grow" /><small>{{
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
        <div v-if="!results.length" class="empty">
          没有匹配的页面或操作
        </div>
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
  width: min(650px, 92vw);
  padding: 0;
  gap: 0;
  display: block;
  border: 1px solid var(--line);
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 26px 80px #15153642;
}
label,
.legend {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--sub);
  padding: 13px 20px;
  border-bottom: 1px solid var(--line);
}
label input,
label input:focus {
  border: 0;
  padding: 0;
  flex: 1;
  box-shadow: none !important;
  font-size: 17px;
}
label button {
  min-height: 22px;
}
#actions {
  height: min(408px, 56vh);
  overflow: auto;
  scrollbar-width: thin;
  padding: 4px 9px;
}
.caption {
  display: block;
  padding: 13px 13px 6px;
}
button[role='option'] {
  width: 100%;
  border: none;
  justify-content: start;
  gap: 12px;
  height: 46px;
  font-size: 14px;
  border-radius: 9px;
}
button[aria-selected='true'] {
  background: var(--accent);
  color: var(--blue);
}
.glyph {
  width: 27px;
  height: 27px;
  flex: none;
  display: grid;
  place-items: center;
  background: var(--soft);
  border-radius: 7px;
  color: var(--sub);
}
[aria-selected='true'] .glyph {
  background: #605ce0;
  color: white;
}
.legend {
  background: var(--side);
  border: 0;
  border-top: 1px solid var(--line);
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
