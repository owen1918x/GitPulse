<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Input, SelectField } from '@/components/ui';
import { useStatistics } from '../composables/useStatistics';
import CommitList from './CommitList.vue';
import { peopleLabel } from './useFilterOptions';

const { drill, analysis, stats, detailFilter, back, sorting, selectProject, name, projects } = useStatistics();
const { state } = useApp();
const query = ref('');
const ranks = computed(() => Object.entries(stats.value.projects)
  .filter(([id, m]) => m.count && name(id).toLowerCase().includes(query.value.toLowerCase().trim()))
  .sort(([,a], [,b]) => b.add + b.del - a.add - a.del));
const sortOptions = [{ label: '按提交时间', value: '' }, { label: '新增行数 ↓', value: 'add' }, { label: '删除行数 ↓', value: 'del' }, { label: '总变更行数 ↓', value: 'total' }] as const;
</script>

<template>
  <div v-if="drill" class="detail-page">
    <div class="page-head">
      <div class="toolbar">
        <Button variant="link" @click="back">
          <ArrowLeft />返回{{ analysis ? '统计分析' : '工作台' }}
        </Button>
        <h1 class="ellipsis">
          {{ drill.title }}
        </h1>
        <small>{{ detailFilter.from }}<template v-if="detailFilter.to !== detailFilter.from"> 至 {{ detailFilter.to }}</template></small>
      </div>
      <Input v-if="drill.active" v-model="query" aria-label="搜索活跃项目" placeholder="搜索活跃项目" />
      <SelectField v-else-if="!drill.excluded" aria-label="明细排序与筛选" :model-value="sorting || ''" :options="[...sortOptions]" @update:model-value="v => sorting = v || undefined" />
    </div>
    <div class="content">
      <p class="range">
        {{ [peopleLabel(detailFilter.people, state.config, stats.people), detailFilter.team, detailFilter.ids.length ? detailFilter.ids.map(name).join('、') : '全部项目', detailFilter.group, detailFilter.tag].filter(Boolean).join(' · ') }}
      </p>
      <template v-if="drill.active">
        <div class="rank labels">
          <span>项目名称</span><span>有效提交</span><span>新增</span><span>删除</span><span>总变更 ↓</span>
        </div>
        <button v-for="[id, m] in ranks" :key="id" class="rank" :title="projects.get(id)?.path" @click="selectProject(id)">
          <span class="ellipsis">{{ name(id) }}</span><span>{{ m.count }}</span><span>+{{ m.add.toLocaleString() }}</span><span>−{{ m.del.toLocaleString() }}</span><span>{{ (m.add + m.del).toLocaleString() }}</span>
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
  border-bottom: 1px solid var(--line);
  min-height: var(--head);
  flex-shrink: 0;
}
.page-head h1 {
  margin: 0;
}
.page-head input {
  max-width: 180px;
}
.range {
  overflow-wrap: anywhere;
}
.range:empty {
  display: none;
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
  border-bottom: 1px solid var(--line);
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
