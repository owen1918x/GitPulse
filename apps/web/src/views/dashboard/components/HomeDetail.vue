<script setup lang="ts">
import type { Week } from '../composables/useWeek';
import { personalDay } from '@gitpulse/shared';
import { Plus } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { stripMarkdownToPlain } from '@/components/editor/codemirror/frontmatter';
import { Button } from '@/components/ui';
import { openQuick } from '@/layouts/desktop';
import { useDiscovery } from '@/stores/discovery';
import { awaitingReview, syncFailed } from '@/utils/pending';
import { useStatistics } from '../composables/useStatistics';

const props = defineProps<{ week: Week, summarizeNotes: boolean }>();
const { state, filter } = useApp();
const { stats, isFetching, today, selected, name, selectDate } = useStatistics();
const discovery = useDiscovery();
const pending = computed(() => [
  { label: '新项目待确认', count: discovery.pending.length, to: '/projects?scan=1' },
  { label: '待审核报告', count: state.reports.filter(awaitingReview).length, to: '/reports' },
  { label: '同步异常', count: state.projects.filter(syncFailed).length, to: '/projects' },
  { label: '执行中的任务', count: state.tasks.length, to: '/tasks' },
].filter(item => item.count));
const max = computed(() => Math.max(1, ...props.week.days.map(day => day.count)));
const projects = computed(() =>
  Object.entries(stats.value.projects)
    .filter(([, m]) => m.count)
    .map(([id, m]) => ({
      id,
      label: name(id),
      count: m.count,
      color: state.projects.find(p => p.id === id)?.color || 'var(--blue)',
    }))
    .sort((a, b) => b.count - a.count),
);
const slices = computed(() => {
  const total = projects.value.reduce((sum, p) => sum + p.count, 0);
  let offset = 0;
  return projects.value.map((project) => {
    const length = project.count * 100 / total;
    const start = offset;
    offset += length;
    return { ...project, start, length };
  });
});
// An unconfigured identity must not claim anyone's commits. The user's own
// quick notes remain readable independently of Git identity setup.
const unassigned = computed(() => !state.config.meId && !state.config.me && !filter.team && !filter.people.length && filter.from === filter.to);
const notes = computed(() =>
  state.notes.filter((n) => {
    if ((!unassigned.value && !personalDay(filter, state.config, !state.projects.some(p => p.enabled))) || filter.includeNotes === false || n.date !== filter.from)
      return false;
    if (!n.pid)
      return !(filter.ids.length || filter.tag || filter.group);
    const p = state.projects.find(p => p.id === n.pid);
    return p?.enabled && (!filter.ids.length || filter.ids.includes(p.link || p.id)) && (!filter.group || p.group === filter.group) && (!filter.tag || p.tags.split(/[,，\s]+/).includes(filter.tag));
  }).sort((a, b) => b.time.localeCompare(a.time)),
);
const showNotes = ref(false);
watch(() => [props.summarizeNotes, filter.from, filter.to, filter.ids, filter.people, filter.team, filter.group, filter.tag, filter.includeNotes], () => {
  showNotes.value = false;
}, { deep: true });
const categories = computed(() => {
  const totals = new Map<string, number>();
  for (const note of notes.value)
    totals.set(note.category, (totals.get(note.category) ?? 0) + 1);
  const sorted = [...totals].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 3).map(([name, count]) => `${name} ${count}`).join(' · ');
  return sorted.length > 3 ? `${top} 等 ${sorted.length} 类` : top;
});
function short(date: string) {
  return date.slice(5).replace('-', '/');
}
</script>

<template>
  <section class="summary">
    <template v-if="state.projects.some(p => p.enabled)">
      <div class="toolbar">
        <h2 class="grow">
          本周提交
        </h2>
        <small>{{ short(week.days[0].date) }} – {{ short(week.days[6].date) }}</small>
      </div>
      <div class="total">
        <b>{{ week.available ? week.total : '—' }}</b> 次
        <small v-if="week.status === '部分完整'">部分完整</small>
      </div>
      <div v-if="week.available" class="week">
        <button
          v-for="day in week.days"
          :key="day.date"
          :class="{ today: day.date === today }"
          :title="day.date > today ? day.date : week.status !== '完整' && !day.count
            ? `${day.date} · 数据未知`
            : `${day.date} · ${day.count} 次提交`"
          :disabled="day.date > today"
          @click="selectDate(day.date)"
        >
          {{ day.count || (day.date <= today && week.status !== '完整' ? '—' : '') }}<i :style="{ height: `${3 + (day.count / max) * 75}px` }" />{{
            day.label
          }}
        </button>
      </div>
      <p v-else>
        {{ week.loading ? '正在查询…' : '暂无可用的本周数据' }}
      </p>
      <hr>
      <div class="toolbar">
        <h2 class="grow">
          项目分布
        </h2>
        <small>{{ selected }}</small>
      </div>
      <div v-if="projects.length" class="breakdown">
        <svg v-if="projects.length <= 5" viewBox="0 0 100 100" aria-hidden="true">
          <circle
            v-for="p in slices"
            :key="p.id"
            cx="50"
            cy="50"
            r="43"
            fill="none"
            :stroke="p.color"
            stroke-width="10"
            transform="rotate(-90 50 50)"
            pathLength="100"
            :stroke-dasharray="`${p.length} ${100 - p.length}`"
            :stroke-dashoffset="-p.start"
          />
          <text x="50" y="50" dominant-baseline="central" text-anchor="middle">{{ stats.metrics.count }}</text>
        </svg>
        <div v-else class="distribution">
          <i v-for="p in projects" :key="p.id" :style="{ flex: p.count, background: p.color }" />
        </div>
        <div class="legend">
          <button v-for="p in projects" :key="p.id" class="project" :title="p.label" @click="filter.ids = [p.id]">
            <i :style="{ background: p.color }" /><span class="ellipsis grow">{{ p.label }}</span>{{ p.count }} 次
          </button>
        </div>
      </div>
      <p v-else-if="isFetching">
        正在读取项目分布…
      </p>
      <p v-else>
        {{ stats.status === '不可用' ? '当前范围无可用数据' : '当前范围暂无有效提交' }}
      </p>
      <hr>
    </template>
    <div class="toolbar">
      <h2><RouterLink to="/notes">{{ unassigned ? '我的工作记录' : selected === '今日' ? '工作记录' : '当日工作记录' }}</RouterLink></h2>
      <small class="badge">{{ notes.length }}</small><span class="grow" /><Button variant="ghost" uniform aria-label="添加工作记录" @click="openQuick()">
        <Plus />
      </Button>
    </div>
    <div v-if="summarizeNotes && notes.length" class="note-summary">
      <span>{{ categories }}</span>
      <Button variant="link" :aria-expanded="showNotes" @click="showNotes = !showNotes">
        {{ showNotes ? '收起原文' : '查看记录原文' }}
      </Button>
    </div>
    <template v-if="!summarizeNotes || showNotes">
      <RouterLink v-for="note in notes" :key="note.id" class="note" :to="{ path: '/notes', query: { edit: note.id } }"><small>{{ note.time }}</small><span>{{ stripMarkdownToPlain(note.text) }}</span></RouterLink>
    </template>
    <p v-if="!notes.length && !summarizeNotes">
      当前范围没有个人工作记录
    </p>
    <template v-if="pending.length">
      <hr><RouterLink v-for="item in pending" :key="item.to" :to="item.to" class="note toolbar">{{ item.label }}<span class="badge">{{ item.count }}</span></RouterLink>
    </template>
  </section>
</template>

<style scoped>
.summary {
  color: var(--sub);
  font-size: 12px;
}
h2,
.project,
.note span,
.total b {
  color: var(--ink);
}
.total {
  margin-top: 14px;
}
.total b {
  font-weight: 550;
  font-size: 27px;
  line-height: 1.2;
}
.week {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  margin-top: 3px;
}
.week button,
.project {
  background: none;
  border: 0;
  color: inherit;
  font-weight: 400;
}
.week button {
  padding: 0;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  width: 13%;
  border-radius: var(--radius-sm);
}
.week i {
  display: block;
  background: light-dark(var(--gray-fixed-200), var(--gray-fixed-500));
  border-radius: 4px 4px 1px 1px;
  width: min(22px, 90%);
  transition: height 0.32s var(--ease-out);
}
.week .today {
  color: var(--blue);
}
.today i {
  background: var(--blue);
}
hr {
  border: none;
  border-top: var(--hairline) solid var(--color-border);
  margin: 24px 0;
}
.summary {
  container-type: inline-size;
}
.breakdown {
  margin-top: 15px;
}
.breakdown:has(svg) {
  display: flex;
  align-items: center;
  gap: 12px;
}
.breakdown svg {
  width: min(34%, 96px);
}
.breakdown text {
  fill: var(--ink);
  font-size: 18px;
  font-weight: 600;
}
.legend {
  min-width: 0;
  flex: 1;
}
@container (max-width: 230px) {
  .breakdown:has(svg) {
    flex-direction: column;
  }
  .legend {
    width: 100%;
  }
}
.distribution {
  display: flex;
  gap: 2px;
  height: 9px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  margin-bottom: 11px;
}
.project {
  width: 100%;
  padding: 6px 2px;
  gap: 10px;
  text-align: left;
  color: var(--ink);
}
.project i {
  flex: none;
  border-radius: 2px;
  width: 8px;
  height: 8px;
}
.note-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 8px;
  overflow-wrap: anywhere;
}
.note,
.note small {
  display: block;
}
.note {
  margin-top: 15px;
  line-height: 1.7;
  font-size: 13px;
}
.note span {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.note:hover span,
h2 a:hover {
  color: var(--blue);
}
p {
  margin-top: 15px;
}
.badge {
  background: var(--soft);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
}
</style>
