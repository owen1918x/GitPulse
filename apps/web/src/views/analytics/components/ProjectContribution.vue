<script setup lang="ts">
import { ArrowUpRight, ChevronDown, FolderGit2 } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import Chart from '@/components/charts/Chart.vue';
import { Button } from '@/components/ui';
import { formatCount as fmt, formatLineCount } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

const { distribution, metrics, stats, selectProject, known, projects, isFetching } = useStatistics();
const { state } = useApp();
const total = computed(() => metrics.value.add + metrics.value.del);
const slices = computed(() => {
  const used = new Set<string>();
  const labels = new Set<string>();
  return distribution.value.map((p, index) => {
    const project = projects.value.get(p.id);
    let color = project?.color;
    if (!color || used.has(color))
      color = `hsl(${(index * 137 + 240) % 360} 53% 55%)`;
    used.add(color);
    let key = p.key;
    for (let i = 2; labels.has(key); i++) key = `${p.key} · ${i}`;
    labels.add(key);
    const share = total.value ? 100 * p.value / total.value : 0;
    return { ...p, color, key, path: project?.path, share };
  });
});
const expanded = ref(false);
const limit = 8;
const visible = computed(() => expanded.value ? slices.value : slices.value.slice(0, limit));
const ring = computed(() => slices.value.length <= 5);
function percentage(share: number) {
  if (share > 0 && share < 1)
    return '<1%';
  if (share > 99 && share < 100)
    return '>99%';
  return `${Math.round(share)}%`;
}
function pickSlice(label: string) {
  const slice = slices.value.find(p => p.key === label);
  if (slice)
    select(slice.id);
}
function select(id: string) {
  selectProject(id);
}
</script>

<template>
  <section class="contribution" aria-label="项目贡献">
    <div class="toolbar">
      <h2 class="grow">
        项目贡献
      </h2>
      <RouterLink to="/projects">管理项目 <ArrowUpRight :size="14" /></RouterLink>
    </div>
    <template v-if="known && slices.length">
      <div v-if="ring" class="project-ring">
        <Chart :data="slices" type="ring" :height="164" @select="pickSlice" />
        <div>
          <strong>{{ slices.length }}</strong>个项目
        </div>
      </div>
      <p class="summary">
        <span>变更行数</span><b>{{ fmt(total) }}</b>
      </p>
      <button
        v-for="p in visible"
        :key="p.id"
        class="project"
        :title="[p.key, p.path, '查看关联提交'].filter(Boolean).join(' · ')"
        :aria-label="`查看 ${p.key} 的提交，变更 ${fmt(p.value)} 行，${p.path || ''}`"
        @click="select(p.id)"
      >
        <span class="name"><i v-if="ring" :style="{ background: p.color }" /><span class="ellipsis">{{ p.key }}</span></span>
        <span>{{ fmt(p.value) }}</span>
        <small>{{ percentage(p.share) }}</small>
        <span v-if="!ring" class="track"><i :style="{ width: `${p.share}%` }" /></span>
      </button>
      <Button v-if="slices.length > limit" variant="link" class="toggle" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起项目' : `查看全部 ${slices.length} 个项目` }}<ChevronDown />
      </Button>
    </template>
    <p v-else class="no-data" role="status">
      <FolderGit2 :size="18" />{{ isFetching ? '正在读取项目贡献…' : known ? '暂无代码变更' : '当前范围无可用统计' }}
    </p>
  </section>
  <hr>
  <h2>增删比例</h2>
  <div class="ratio">
    <template v-if="known && total">
      <i v-if="metrics.add" :style="{ flex: metrics.add }" />
      <b v-if="metrics.del" :style="{ flex: metrics.del }" />
    </template>
  </div>
  <div class="change">
    <span>新增 {{ known ? formatLineCount(metrics.add, '+') : '—' }}</span>
    <span>删除 {{ known ? formatLineCount(metrics.del, '−') : '—' }}</span>
  </div>
  <hr>
  <h2>数据来源</h2>
  <dl>
    <dt>时间归属</dt>
    <dd>作者时间</dd>
    <dt>时区</dt>
    <dd>{{ state.config.zone }}</dd>
    <dt>数据覆盖</dt>
    <dd>{{ isFetching && !known ? '读取中…' : stats.status }}</dd>
    <dt>统计规则</dt>
    <dd>
      <RouterLink to="/settings?tab=统计规则">查看设置<ArrowUpRight :size="14" /></RouterLink>
    </dd>
  </dl>
</template>

<style scoped>
a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--sub);
}
a:hover {
  color: var(--blue);
}
.project-ring {
  position: relative;
  margin-top: 8px;
}
.project-ring div:last-child,
.no-data {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--sub);
  font-size: 12px;
}
.project-ring div:last-child {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.no-data {
  min-height: 100px;
  gap: 8px;
}
strong {
  font-size: 22px;
  color: var(--ink);
}
.summary,
.change {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
}
.summary {
  color: var(--sub);
  margin: 14px 0 6px;
}
.summary b {
  color: var(--ink);
  font-weight: 600;
}
.project {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 40px;
  width: 100%;
  background: none;
  border: none;
  text-align: left;
  gap: 5px 8px;
  padding: 6px 2px;
  font-weight: 400;
}
.project:hover,
.project:focus-visible {
  color: var(--blue);
  background: var(--soft);
}
.name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.name i {
  flex: none;
  height: 8px;
  width: 8px;
  border-radius: 50%;
}
small {
  text-align: right;
  font-size: 12px;
  color: var(--sub);
}
.track {
  grid-column: 1 / -1;
  background: var(--soft);
  border-radius: 2px;
  height: 3px;
}
.track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--blue);
}
.toggle {
  margin-top: 6px;
  font-size: 12px;
}
.toggle[aria-expanded='true'] svg {
  transform: rotate(180deg);
}
hr {
  margin: 20px 0;
  border-color: var(--color-border);
}
.ratio {
  display: flex;
  gap: 2px;
  height: 7px;
  border-radius: 3px;
  background: var(--soft);
  margin: 14px 0 8px;
  overflow: hidden;
}
.ratio i,
.change span:first-child {
  color: var(--green);
}
.ratio b,
.change span:last-child {
  color: var(--red);
}
.ratio > * {
  background: currentColor;
}
dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px;
  font-size: 13px;
  margin-top: 14px;
}
dt {
  color: var(--sub);
}
dd {
  margin: 0;
  text-align: right;
  overflow-wrap: anywhere;
}
</style>
