<script setup lang="ts">
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import Chart from '@/components/charts/Chart.vue';
import { Button, SelectField } from '@/components/ui';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCount as fmt } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

const { known, stats, graph, pick, key, scroll, selectDate, name } = useStatistics();

const { filter } = useApp();
const view = ref('人员贡献');
const paired = computed(() =>
  graph.value.flatMap(({ key }) =>
    ['新增行数', '删除行数'].map(s => ({
      key,
      series: s,
      value: (stats.value.dimensions[s]?.[key] || 0) * (s === '新增行数' ? 1 : -1),
    })),
  ),
);
const breakdown = computed(() =>
  Object.entries(stats.value.dimensions[view.value] || {})
    .sort(([a, x], [b, y]) => (view.value === '提交时段' ? a.localeCompare(b) : y - x))
    .slice(0, 12)
    .map(([key, value]) => ({ key, value })),
);
function drill(s: string) {
  pick.value = view.value;
  key.value = s;
  scroll();
}
</script>

<template>
  <section v-if="known" class="project-table">
    <h2>项目明细</h2>
    <div class="scroll">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>项目</TableHead>
            <TableHead>有效提交</TableHead>
            <TableHead>新增</TableHead>
            <TableHead>删除</TableHead>
            <TableHead>净增</TableHead>
            <TableHead>总变更</TableHead>
            <TableHead>文件数</TableHead>
            <TableHead>文件变更次数</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="(m, id) in stats.projects" :key="id">
            <TableCell>
              <Button
                variant="link"
                @click="
                  () => {
                    filter.ids = [String(id)];
                    scroll();
                  }
                "
              >
                {{ name(String(id)) }}
              </Button>
            </TableCell>
            <TableCell>{{ fmt(m.count) }}</TableCell>
            <TableCell>+{{ fmt(m.add) }}</TableCell>
            <TableCell>−{{ fmt(m.del) }}</TableCell>
            <TableCell>{{ fmt(m.add - m.del) }}</TableCell>
            <TableCell>{{ fmt(m.add + m.del) }}</TableCell>
            <TableCell>{{ fmt(m.files) }}</TableCell>
            <TableCell>{{ fmt(m.touches) }}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
    <div v-if="!Object.keys(stats.projects).length" class="empty">
      当前筛选范围暂无项目
    </div>
  </section>
  <section class="grid2">
    <div class="panel">
      <div class="toolbar">
        <h2 class="grow">
          分布分析
        </h2>
        <SelectField
          v-model="view"
          aria-label="分析维度"
          :options="[
            '人员贡献',
            '提交类型',
            '星期分布',
            '提交时段',
            '文件类型',
            '编程语言',
            '高频文件',
          ]"
        />
      </div>
      <Chart v-if="breakdown.length" :data="breakdown" type="bar" @select="drill" />
      <div v-else class="empty">
        暂无数据
      </div>
    </div>
    <div class="panel">
      <h2>新增与删除</h2>
      <Chart v-if="paired.length" :data="paired" type="pair" @select="selectDate" />
      <div v-else class="empty">
        暂无数据
      </div>
    </div>
  </section>
</template>

<style scoped>
.project-table h2 {
  margin-bottom: 14px;
}
.project-table :deep(table) {
  min-width: 540px;
}
.project-table :is(td, th) {
  text-align: right;
  white-space: nowrap;
  padding: 8px;
}
.project-table :is(td, th):first-child {
  text-align: left;
}
.project-table button {
  min-height: 20px;
  padding: 0;
  overflow: hidden;
  display: block;
  text-overflow: ellipsis;
  max-width: 185px;
}
.project-table td:nth-child(3) {
  color: var(--green);
}
.project-table td:nth-child(4) {
  color: var(--red);
}
</style>
