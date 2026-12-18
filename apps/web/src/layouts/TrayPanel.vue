<script setup lang="ts">
import type { ViewStats } from '@/client';
import { day } from '@gitpulse/shared';
import { useNow } from '@vueuse/core';
import { formatInTimeZone } from 'date-fns-tz';
import {
  Activity,
  ArrowUpRight,
  ChevronRight,
  FilePenLine,
  GitCommitHorizontal,
  NotebookPen,
  RefreshCw,
} from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { empty, revision, useApp } from '@/client';
import { Button } from '@/components/ui';
import { closePanel, desktop, desktopInfo, openQuick } from './desktop';

const { state, post, refresh } = useApp();
const router = useRouter();
const now = useNow({ interval: 30000 });
const today = computed(() => day(+now.value, state.config.zone));
const report = computed(() =>
  state.reports.find(r => r.kind === '日报' && r.filter.from === today.value),
);
const stats = ref(empty());
const busy = ref(false);
const syncStatus = computed(() => {
  if (busy.value || state.tasks.some(t => t.name.startsWith('同步')))
    return '同步中…';
  const last = Math.max(0, ...state.projects.filter(p => p.enabled).map(p => p.last));
  if (!last)
    return '尚未同步';
  const mins = Math.floor((+now.value - last) / 60000);
  return mins < 1
    ? '刚刚同步'
    : mins < 60
      ? `${mins} 分钟前同步`
      : `${formatInTimeZone(last, state.config.zone, 'MM-dd HH:mm')} 同步`;
});
const projects = computed(() =>
  Object.entries(stats.value.projects).filter(([, m]) => m.count > 0),
);
watch(
  [revision, today],
  async (_, __, onCleanup) => {
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    const date = today.value;
    const value = await post<ViewStats>('/stats', {
      filter: {
        from: date,
        to: date,
        ids: [],
        people: state.config.me ? [state.config.me] : [],
        group: '',
        tag: '',
        team: '',
      },
      limit: 1,
      offset: 0,
    });
    if (!cancelled)
      stats.value = value;
  },
  { immediate: true },
);
async function sync() {
  if (busy.value)
    return;
  busy.value = true;
  try {
    await post('/sync');
    await refresh();
  }
  finally {
    busy.value = false;
  }
}
async function go(name: 'reports' | 'main') {
  if (desktop)
    return desktop.open(name);
  await closePanel();
  await router.push(name === 'main' ? '/' : '/reports');
}
</script>

<template>
  <section class="tray-panel">
    <div class="toolbar head">
      <span class="pulse-logo"><Activity /></span><strong>GitPulse</strong><span class="grow" /><i />{{ syncStatus }}
    </div>
    <div class="today">
      <div class="toolbar">
        <b>今日开发</b><span class="grow" />{{
          formatInTimeZone(now, state.config.zone, 'M 月 d 日')
        }}
      </div>
      <div class="toolbar numbers">
        <strong>{{ stats.status === '不可用' ? '—' : stats.metrics.count }}</strong>次提交<span
          class="number-projects"
        >{{ projects.length }} 个项目</span><span class="grow" /><b>+{{ stats.metrics.add.toLocaleString() }}</b><b>−{{ stats.metrics.del.toLocaleString() }}</b>
      </div>
      <div class="distribution">
        <i
          v-for="[id, m] in projects"
          :key="id"
          :style="{
            flex: m.count,
            background: state.projects.find(p => p.id === id)?.color || 'var(--blue)',
          }"
        />
      </div>
      <div class="toolbar">
        <GitCommitHorizontal :size="16" /><span class="ellipsis grow">{{
          stats.rows[0]?.subject || (stats.status === '不可用' ? '暂无可用统计' : '今天还没有提交')
        }}</span>
      </div>
    </div>
    <Button variant="ghost" @click="openQuick">
      <NotebookPen />快速记录<span class="grow" /><kbd
        v-if="desktopInfo?.shortcut"
        class="desktop-key"
      >{{
        desktopInfo.shortcut.replace(
          'CommandOrControl',
          desktopInfo.platform === 'darwin' ? '⌘' : 'Ctrl',
        )
      }}</kbd>
    </Button>
    <Button variant="ghost" @click="go('reports')">
      <FilePenLine />查看工作报告<span class="grow" /><span v-if="report" class="pill">{{
        report.state
      }}</span><ChevronRight />
    </Button>
    <Button variant="ghost" :disabled="busy || !state.projects.some(p => p.enabled)" @click="sync">
      <RefreshCw :class="{ spin: busy }" />同步全部项目<span class="grow" /><small>{{ state.projects.filter(p => p.enabled).length }} 个项目</small>
    </Button>
    <div class="toolbar bottom">
      <Button variant="link" @click="go('main')">
        打开 GitPulse<ArrowUpRight />
      </Button><span class="grow" /><Button variant="link" @click="closePanel">
        收起
      </Button>
    </div>
  </section>
</template>

<style scoped>
.tray-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 0 12px;
  font-size: 12px;
  color: var(--sub);
}
.head {
  padding: 18px 6px;
}
.head i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--green);
}
strong {
  font-size: 17px;
  color: var(--ink);
}
.today {
  margin: 0 3px 10px;
  padding: 15px;
  border: 1px solid var(--line);
  background: linear-gradient(
    130deg,
    color-mix(in srgb, var(--accent) 60%, var(--paper)),
    var(--side)
  );
  border-radius: 12px;
}
.today b {
  font-size: 13px;
  color: var(--ink);
}
.numbers {
  margin: 10px 0;
  gap: 6px;
}
.number-projects {
  border-left: 1px solid var(--line);
  padding-left: 9px;
  margin-left: 3px;
}
.numbers strong {
  font-size: 26px;
}
.numbers b {
  color: var(--green);
  font-family: Consolas, monospace;
}
.numbers b:last-child {
  color: var(--red);
}
.distribution {
  display: flex;
  gap: 3px;
  border-radius: 4px;
  overflow: hidden;
  height: 6px;
  background: var(--line);
  margin-bottom: 15px;
}
.tray-panel > button {
  width: 100%;
  height: 42px;
  justify-content: flex-start;
  padding: 0 11px;
  color: var(--ink);
  gap: 12px;
}
.bottom {
  margin: auto -12px 0;
  padding: 7px 12px;
  background: var(--side);
  border-top: 1px solid var(--line);
}
</style>
