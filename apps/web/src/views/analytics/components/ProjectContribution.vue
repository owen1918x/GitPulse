<script setup lang="ts">
import { ArrowUpRight, FolderGit2 } from 'lucide-vue-next';
import { computed } from 'vue';
import { useApp } from '@/client';
import Chart from '@/components/charts/Chart.vue';
import { formatCount as fmt } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

const { distribution, metrics, stats, scroll, known } = useStatistics();
const { filter, state } = useApp();
const total = computed(() => metrics.value.add + metrics.value.del);
const slices = computed(() => {
  const used = new Set<string>();
  const labels = new Set<string>();
  return distribution.value.map((p, index) => {
    let color = state.projects.find(item => item.id === p.id)?.color;
    if (!color || used.has(color))
      color = `hsl(${(index * 137 + 240) % 360} 53% 55%)`;
    used.add(color);
    let key = p.key;
    for (let i = 2; labels.has(key); i++) key = `${p.key} · ${i}`;
    labels.add(key);
    return { ...p, color, key };
  });
});
function pickSlice(label: string) {
  const slice = slices.value.find(p => p.key === label);
  if (slice)
    select(slice.id);
}
function select(id: string) {
  filter.ids = [id];
  scroll();
}
</script>

<template>
  <div class="toolbar">
    <h2 class="grow">
      项目贡献
    </h2>
    <RouterLink to="/projects">管理项目 <ArrowUpRight :size="14" /></RouterLink>
  </div>
  <div v-if="distribution.length" class="contribution">
    <div class="project-ring">
      <Chart :data="slices" type="ring" :height="180" @select="pickSlice" />
      <div>
        <strong>{{ fmt(total) }}</strong>变更行数
      </div>
    </div>
    <button v-for="p in slices" :key="p.id" @click="select(p.id)">
      <i :style="{ background: p.color }" /><span class="ellipsis grow">{{ p.key }}</span>{{ fmt(p.value) }}<small>{{ Math.round((100 * p.value) / total) }}%</small>
    </button>
  </div>
  <div v-else class="empty">
    <FolderGit2 />{{ known ? '暂无代码变更' : '当前范围无可用统计' }}
  </div>
  <hr>
  <h2>增删比例</h2>
  <div class="ratio">
    <i v-if="known && total" :style="{ width: `${(metrics.add / total) * 100}%` }" /><b
      v-if="known && total"
      class="grow"
    />
  </div>
  <div class="toolbar change">
    <span class="grow">新增 {{ known ? fmt(metrics.add) : '—' }}</span>删除 {{ known ? fmt(metrics.del) : '—' }}
  </div>
  <hr>
  <h2>统计口径</h2>
  <dl>
    <dt>时间归属</dt>
    <dd>作者时间</dd>
    <dt>时区</dt>
    <dd>{{ state.config.zone }}</dd>
    <dt>数据覆盖</dt>
    <dd>{{ stats.status }}</dd>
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
  margin-block: 14px;
}
.project-ring div:last-child {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--sub);
  font-size: 12px;
  pointer-events: none;
}
strong {
  font-size: 21px;
  color: var(--ink);
}
.contribution button {
  width: 100%;
  background: none;
  border: none;
  text-align: left;
  gap: 9px;
  padding: 5px 3px;
}
.contribution button:hover {
  color: var(--blue);
  background: var(--soft);
}
.contribution i {
  height: 8px;
  width: 8px;
  border-radius: 50%;
}
small {
  min-width: 38px;
  text-align: right;
}
hr {
  margin: 24px 0;
  border-color: var(--line);
}
.ratio {
  display: flex;
  gap: 2px;
  height: 9px;
  border-radius: 5px;
  background: var(--soft);
  margin: 18px 0 10px;
  overflow: hidden;
}
.ratio i,
.change span {
  color: var(--green);
}
.ratio b,
.change {
  color: var(--red);
  font-size: 13px;
}
.ratio > * {
  background: currentColor;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 14px;
  font-size: 13px;
  margin-top: 16px;
}
dt {
  color: var(--sub);
}
dd {
  text-align: right;
  overflow-wrap: anywhere;
}
</style>
