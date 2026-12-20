<script setup lang="ts">
import { copyPairs, pairKey } from '@gitpulse/shared';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Input, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import { formatLineCount } from '@/utils/formatCount';
import { useStatistics } from '../composables/useStatistics';
import CommitList from './CommitList.vue';
import ProjectRelations from './ProjectRelations.vue';
import { peopleLabel } from './useFilterOptions';

const { drill, analysis, stats, detailStats, detailFilter, detailsPending, back, selectProject, name, projects, dated, singleDay, dayView: day, shiftDay, today, search } = useStatistics();
const { state } = useApp();
const query = ref('');
const ranks = computed(() => Object.entries(stats.value.projects)
  .filter(([id, m]) => m.count && name(id).toLowerCase().includes(query.value.toLowerCase().trim()))
  .sort(([,a], [,b]) => b.add + b.del - a.add - a.del));
const scope = computed(() => {
  const f = detailFilter.value;
  return [peopleLabel(f.people, state.config, stats.value.people), f.team, f.ids.length ? f.ids.map(name).join('、') : '全部项目', f.group, f.tag].filter(Boolean).join(' · ');
});
const figures = computed(() => {
  const m = detailStats.value.metrics;
  if (!dated.value || detailsPending.value || detailStats.value.status === '不可用')
    return '';
  const text = `有效提交 ${m.count.toLocaleString()} 次 · ${formatLineCount(m.add, '+')} / ${formatLineCount(m.del, '−')} 行 · ${m.active} 个项目`;
  return search.value.trim() ? `${text}（未按搜索过滤）` : text;
});
const overlapping = computed(() => new Set(day.value.shared.flatMap(s => s.copies.map(copy => pairKey(s.main, copy)))));
const pairs = computed(() => detailsPending.value
  ? []
  : copyPairs(state.projects, day.value.shared, state.config.separate, id => detailStats.value.projects[id]?.count ?? 0)
      .filter(p => overlapping.value.has(pairKey(p.main, p.copy))));
const open = computed(() => new Set(pairs.value.map(p => pairKey(p.main, p.copy))));
const shared = computed(() => day.value.shared.filter(s => s.copies.some(copy => open.value.has(pairKey(s.main, copy)))));
const repeated = computed(() => shared.value.reduce((n, s) => n + s.count, 0));
const relating = ref(false);
function navigate(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  if (!singleDay.value || event.altKey || event.ctrlKey || event.metaKey || target.closest('input, textarea, [role=combobox], [role=listbox], .project-switch'))
    return;
  event.preventDefault();
  shiftDay(event.key === 'ArrowLeft' ? -1 : 1);
}
</script>

<template>
  <div v-if="drill" class="detail-page" @keydown.left.exact="navigate" @keydown.right.exact="navigate">
    <div class="page-head">
      <div class="toolbar">
        <Button variant="link" @click="back">
          <ArrowLeft />返回{{ analysis ? '统计分析' : '工作台' }}
        </Button>
        <h1 class="ellipsis">
          {{ drill.title }}
        </h1>
        <span v-if="singleDay" class="day-nav">
          <Button variant="ghost" uniform size="sm" aria-label="前一天" title="前一天（←）" @click="shiftDay(-1)"><ChevronLeft /></Button>
          <small>{{ detailFilter.from }}</small>
          <Button variant="ghost" uniform size="sm" aria-label="后一天" title="后一天（→）" :disabled="detailFilter.from >= today" @click="shiftDay(1)"><ChevronRight /></Button>
        </span>
        <small v-else>{{ detailFilter.from }}<template v-if="detailFilter.to !== detailFilter.from"> 至 {{ detailFilter.to }}</template></small>
      </div>
      <Input v-if="drill.active" v-model="query" aria-label="搜索活跃项目" placeholder="搜索活跃项目" />
    </div>
    <div class="content">
      <p class="range">
        <span>范围：{{ scope }}</span>
        <strong v-if="figures">{{ figures }}</strong>
        <span v-if="repeated" class="repeated" :title="pairs.map(p => `${name(p.main)} 与 ${name(p.copy)} 包含相同提交，统计中可能重复计算`).join('\n')">
          含 {{ repeated }} 条重复提交 ·
          <Popover v-model:open="relating">
            <PopoverTrigger as-child>
              <button type="button" class="relate">设置项目关系</button>
            </PopoverTrigger>
            <PopoverContent align="start" class="relation-sheet" aria-label="项目关系">
              <h3>这些项目包含相同的提交</h3>
              <ProjectRelations :pairs="pairs" @done="relating = false" />
            </PopoverContent>
          </Popover>
        </span>
      </p>
      <template v-if="drill.active">
        <div class="rank labels">
          <span>项目名称</span><span>有效提交</span><span>新增</span><span>删除</span><span>总变更 ↓</span>
        </div>
        <button v-for="[id, m] in ranks" :key="id" class="rank" :title="projects.get(id)?.path" @click="selectProject(id)">
          <span class="ellipsis">{{ name(id) }}</span><span>{{ m.count }}</span><span>{{ formatLineCount(m.add, '+') }}</span><span>{{ formatLineCount(m.del, '−') }}</span><span>{{ (m.add + m.del).toLocaleString() }}</span>
        </button>
        <div v-if="!ranks.length" class="empty">
          暂无匹配的活跃项目
        </div>
      </template>
      <CommitList v-else />
    </div>
  </div>
</template>

<style scoped>
.detail-page {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
}
.content {
  overflow: auto;
  padding: var(--page-y) var(--page-x);
}
.page-head,
.toolbar {
  flex-wrap: wrap;
  min-width: 0;
}
.page-head {
  margin: 0;
  padding: 12px var(--page-x);
  border-bottom: var(--hairline) solid var(--color-border);
  min-height: var(--head);
  flex-shrink: 0;
}
.page-head h1 {
  margin: 0;
}
.day-nav {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-variant-numeric: tabular-nums;
}
.day-nav button {
  width: 28px;
  padding: 0 !important;
}
.day-nav svg {
  width: 15px;
}
.page-head input {
  max-width: 180px;
}
.range {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  margin: 0 0 12px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.range > * + * {
  padding-left: 12px;
  border-left: var(--hairline) solid var(--color-border);
}
.range strong {
  color: var(--ink);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.range .repeated {
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-xs);
  background: var(--hover);
}
.range .relate {
  padding: 0;
  border: 0;
  background: none;
  color: var(--blue);
  font: inherit;
  cursor: pointer;
}
.range,
small,
.labels {
  font-size: 12px;
  color: var(--sub);
}
.rank {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(140px, 1fr) repeat(4, minmax(90px, 14%));
  padding: 12px;
  text-align: right;
  border: 0;
  border-bottom: var(--hairline) solid var(--color-border);
  background: none;
  font-variant-numeric: tabular-nums;
}
button.rank:hover {
  background: var(--hover);
}
.rank span:first-child {
  text-align: left;
}
</style>
