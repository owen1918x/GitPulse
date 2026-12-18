<script setup lang="ts">
import { iso } from '@gitpulse/shared';
import { parseISO, subDays } from 'date-fns';
import { CalendarDays, Folder, SlidersHorizontal, UserRound } from 'lucide-vue-next';
import { computed, defineAsyncComponent } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox, SelectField } from '@/components/ui';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { confirm as confirmAction } from '@/services/dialog';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

const WorkspaceDate = defineAsyncComponent(() => import('@/components/WorkspaceDate.vue'));
const {
  analysis,
  expanded,
  today,
  choices,
  selected,
  extra,
  compare,
  custom,
  range,
  setPeriod,
  error,
  isFetching,
  stats,
  reset,
} = useStatistics();
const { state, filter, post, save, notify } = useApp();
const groups = computed(() => [...new Set(state.projects.map(p => p.group).filter(Boolean))]);
const teams = computed(() => [...new Set(stats.value.people.map(p => p.team).filter(Boolean))]);
const tags = computed(() => [
  ...new Set(state.projects.flatMap(p => p.tags.split(/[,，\s]+/)).filter(Boolean)),
]);
const people = computed(() => [
  ...new Set([...stats.value.people.map(p => p.name), ...filter.people]),
]);
const projects = computed(() => state.projects.filter(p => p.enabled && !p.link));
const projectOptions = computed(() => [
  { value: '', label: '全部项目' },
  ...projects.value.map(p => ({ label: p.name, value: p.id })),
]);
const peopleOptions = computed(() => [
  { value: '', label: '全部人员' },
  ...people.value.map(value => ({
    value,
    label: value === state.config.me ? `我 · ${value}` : value,
  })),
]);
function toggle(list: string[], value: string, active?: boolean | 'indeterminate') {
  if (active === true)
    return [...new Set([...list, value])];
  return list.filter(item => item !== value);
}
function first(n: number) {
  return iso(subDays(parseISO(today.value), n - 1));
}
function recent(n: number) {
  selected.value = `${n} 天`;
  filter.from = first(n);
  filter.to = today.value;
}
async function expandIndex() {
  const from = filter.from;
  if (
    !from
    || from > today.value
    || !(await confirmAction(
      `将所有启用项目的索引起点至少扩展到 ${from}，并启动同步。`,
      '扩展索引范围？',
      '扩展并同步',
    ))
  ) {
    return;
  }
  const since = state.config.since;
  const previous = /^\d+$/.test(since)
    ? iso(subDays(parseISO(today.value), Number(since) - 1))
    : since;
  if (since !== '0' && from < previous) {
    state.config.since = from;
    await save();
  }
  await post('/sync', {});
  notify('正在补充索引，可在任务中心查看进度');
}
</script>

<template>
  <template v-if="analysis || expanded">
    <div class="toolbar filters">
      <SelectField
        aria-label="人员"
        :options="peopleOptions"
        :model-value="
          filter.people.length === 1 ? filter.people[0] : filter.people.length ? undefined : ''
        "
        :placeholder="`已选 ${filter.people.length} 人`"
        @update:model-value="v => (filter.people = v ? [v] : [])"
      >
        <template #icon>
          <UserRound />
        </template>
      </SelectField>
      <SelectField
        aria-label="项目"
        group-label="项目"
        :options="projectOptions"
        :model-value="filter.ids.length === 1 ? filter.ids[0] : filter.ids.length ? undefined : ''"
        :placeholder="`已选 ${filter.ids.length} 项`"
        @update:model-value="v => (filter.ids = v ? [v] : [])"
      >
        <template #icon>
          <Folder />
        </template>
      </SelectField>
      <Button variant="outline" :aria-expanded="extra" @click="extra = !extra">
        <SlidersHorizontal />{{ extra ? '收起' : '筛选' }}
      </Button>
      <Button
        v-if="
          filter.group
            || filter.team
            || filter.tag
            || filter.ids.length
            || filter.people.length
            || selected !== '今日'
        "
        variant="link"
        @click="reset"
      >
        重置
      </Button>
      <span class="grow" /><SelectField
        aria-label="日期范围"
        group-label="日期范围"
        :model-value="selected"
        :options="choices.includes(selected) ? choices : [selected, ...choices]"
        @update:model-value="setPeriod"
      >
        <template #icon>
          <CalendarDays />
        </template>
      </SelectField>
      <template v-if="selected === '自定义'">
        <WorkspaceDate v-model="filter.from" label="开始日期" />至<WorkspaceDate
          v-model="filter.to"
          label="结束日期"
        />
      </template>

      <Button
        v-if="analysis"
        :aria-expanded="compare"
        variant="outline"
        @click="
          () => {
            if (!compare) custom = [...range];
            compare = !compare;
          }
        "
      >
        自定义对比
      </Button>
      <SelectionRail v-if="analysis" class="segment" aria-label="统计周期">
        <button
          v-for="n in [7, 14, 30, 90]"
          :key="n"
          :aria-pressed="filter.to === today && filter.from === first(n)"
          @click="recent(n)"
        >
          {{ n }} 天
        </button>
      </SelectionRail>
      <span
        v-if="state.projects.length && (isFetching || stats.status !== '完整')"
        class="small muted"
      >{{ isFetching ? '正在查询…' : `数据${stats.status}` }}</span>
    </div>
    <div v-if="extra" class="panel stack reveal">
      <div class="toolbar">
        <span>项目</span><label v-for="p in projects" :key="p.id"><Checkbox
          :model-value="filter.ids.includes(p.id)"
          @update:model-value="active => (filter.ids = toggle(filter.ids, p.id, active))"
        />{{ p.name }}</label>
      </div>
      <div class="toolbar">
        <span>人员</span><label v-for="n in people" :key="n"><Checkbox
          :model-value="filter.people.includes(n)"
          @update:model-value="active => (filter.people = toggle(filter.people, n, active))"
        />{{ n }}</label>
      </div>
      <div class="toolbar">
        <SelectField
          v-model="filter.group"
          aria-label="分组"
          :options="[{ label: '所有分组', value: '' }, ...groups]"
        />
        <SelectField
          v-model="filter.team"
          aria-label="团队"
          :options="[{ label: '所有团队', value: '' }, ...teams]"
        />
        <SelectField
          v-model="filter.tag"
          aria-label="标签"
          :options="[{ label: '所有标签', value: '' }, ...tags]"
        />
      </div>
    </div>
    <div v-if="compare" class="toolbar reveal">
      对比区间<WorkspaceDate v-model="custom[0]" label="对比开始日期" />至<WorkspaceDate
        v-model="custom[1]"
        label="对比结束日期"
      />
    </div>
  </template>
  <p v-if="error" class="warning">
    {{ error.message }}
  </p>
  <div v-if="stats.warnings.length" class="warning">
    <p v-for="w in stats.warnings" :key="w">
      {{ w }}
    </p>
    <Button
      v-if="stats.warnings.some(w => w.includes('仅覆盖'))"
      variant="outline"
      @click="expandIndex"
    >
      补充此日期范围的索引
    </Button>
    <router-link to="/settings?tab=统计规则">调整索引范围 →</router-link>
  </div>
</template>

<style scoped>
.reveal {
  animation: rise 160ms var(--ease-out);
}
.filters :deep([data-slot='select-trigger']) {
  max-width: 180px;
}
</style>
