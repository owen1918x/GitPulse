<script setup lang="ts">
import type { ViewStats } from '@/client';
import { day, defaultPeople } from '@gitpulse/shared';
import { formatInTimeZone } from 'date-fns-tz';
import {
  Activity,
  ArrowUpRight,
  ChevronRight,
  FilePenLine,
  Files,
  GitCommitHorizontal,
  NotebookPen,
  RefreshCw,
} from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { empty, revision, useApp } from '@/client';
import { Button } from '@/components/ui';
import { formatLineCount } from '@/utils/formatCount';
import { closePanel, desktop, desktopInfo, openQuick } from './desktop';

import { useSyncStatus } from './useSyncStatus';

const { state, post } = useApp();
const router = useRouter();
const { enabled, failed, syncing, syncStatus, sync, now } = useSyncStatus('tray');
const today = computed(() => day(+now.value, state.config.zone));
const report = computed(() =>
  state.reports.find(r => r.kind === '日报' && r.filter.from === today.value),
);
const stats = ref(empty());
const loading = ref(true);
const stale = ref(false);
let lastScope = '';
const unavailable = computed(() => stats.value.status === '不可用');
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
    const people = defaultPeople(state.config);
    const { following, ignored, aliases, collections, zone } = state.config;
    const scope = JSON.stringify([date, zone, people, following, ignored, aliases, collections, enabled.value.map(p => p.id)]);
    if (lastScope !== scope) {
      stats.value = empty();
      stale.value = false;
    }
    loading.value = true;
    try {
      const value = await post<ViewStats>('/stats', {
        filter: {
          from: date,
          to: date,
          ids: [],
          people,
          group: '',
          tag: '',
          team: '',
        },
        limit: 1,
        offset: 0,
      });
      if (!cancelled) {
        stale.value = value.status === '不可用' && !unavailable.value;
        if (!stale.value) {
          lastScope = scope;
          stats.value = value;
        }
      }
    }
    catch {
      if (!cancelled)
        stale.value = !unavailable.value;
    }
    finally {
      if (!cancelled)
        loading.value = false;
    }
  },
  { immediate: true },
);
async function go(name: 'reports' | 'main' | 'daily') {
  if (desktop)
    return desktop.open(name);
  await closePanel();
  await router.push(name === 'main' ? '/' : name === 'daily' ? '/reports?daily=1' : '/reports');
}
</script>

<template>
  <section class="tray-panel">
    <div class="toolbar head">
      <span class="pulse-logo"><Activity /></span><strong>GitPulse</strong><span class="grow" /><i
        :class="{ failed: failed && !syncing, syncing }"
      /><span role="status">{{ syncStatus }}</span>
    </div>
    <div class="today">
      <div class="toolbar">
        <b>今日开发</b><span v-if="stale" class="partial" role="status">刷新失败 · 上次结果</span><span v-else-if="!unavailable && stats.status !== '完整'" class="partial">{{
          stats.status
        }}</span><span class="grow" />{{ formatInTimeZone(now, state.config.zone, 'M 月 d 日') }}
      </div>
      <template v-if="!unavailable">
        <div class="toolbar numbers">
          <strong>{{ stats.metrics.count }}</strong>次提交<span class="number-projects">{{ projects.length }} 个项目</span><span class="grow" /><b>{{ formatLineCount(stats.metrics.add, '+') }}</b><b>{{ formatLineCount(stats.metrics.del, '−') }}</b>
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
          <GitCommitHorizontal :size="16" /><span
            class="ellipsis grow"
            :title="stats.rows[0]?.subject"
          >{{
            stats.rows[0]?.subject
              || (stats.status === '完整' ? '今天还没有提交' : '已同步范围内暂无提交')
          }}</span>
        </div>
      </template>
      <div v-else class="unavailable" role="status">
        <GitCommitHorizontal :size="18" />
        <span>{{
          loading
            ? '正在读取今日统计…'
            : enabled.length
              ? '暂无可用统计，请检查项目同步状态。'
              : '启用项目后可查看今日统计。'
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
    <Button variant="ghost" @click="go('daily')">
      <FilePenLine />生成日报<span class="grow" /><ChevronRight />
    </Button>
    <Button variant="ghost" @click="go('reports')">
      <Files />查看工作报告<span class="grow" /><span v-if="report" class="pill">{{
        report.state
      }}</span><ChevronRight />
    </Button>
    <Button variant="ghost" :disabled="syncing || !enabled.length" @click="sync()">
      <RefreshCw :class="{ spin: syncing }" />同步全部项目<span class="grow" /><small>{{ enabled.length }} 个项目</small>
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
  overflow-y: auto;
  scrollbar-width: thin;
  font-variant-numeric: tabular-nums;
  padding: 0 12px;
  font-size: 12px;
  color: var(--sub);
}
.head {
  padding: 12px 6px;
}
.head i.syncing {
  background: var(--app-color-icon-secondary);
  animation: status-pulse 1.4s var(--cubic-move) infinite;
}
.partial {
  color: var(--color-text-warning);
}
.unavailable {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 92px;
}
.head i.failed {
  background: var(--red);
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
  padding: 12px;
  border: var(--hairline) solid var(--color-border);
  background: var(--side);
  border-radius: var(--radius-xl);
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
  border-left: var(--hairline) solid var(--color-border);
  padding-left: 9px;
  margin-left: 3px;
}
.numbers strong {
  font-size: 26px;
}
.numbers b {
  color: var(--green);
  font-family: var(--font-mono);
}
.numbers b:last-child {
  color: var(--red);
}
.distribution {
  display: flex;
  border-radius: var(--radius-xs);
  overflow: hidden;
  height: 6px;
  background: var(--color-border);
  margin-bottom: 15px;
}
.tray-panel > button {
  width: 100%;
  height: 36px;
  flex-shrink: 0;
  justify-content: flex-start;
  padding: 0 11px;
  color: var(--ink);
  gap: 12px;
  border-radius: var(--menu-item-radius);
}
.tray-panel > button > svg {
  color: var(--app-color-icon-secondary);
}
.tray-panel > button:is(:focus-visible, :hover) > svg:first-child {
  color: var(--app-color-icon-primary);
}
.tray-panel > button small {
  color: var(--sub);
  font-size: 12px;
}
.bottom {
  margin: auto -12px 0;
  padding: 7px 12px;
  background: var(--side);
  border-top: var(--hairline) solid var(--color-border);
}
</style>
