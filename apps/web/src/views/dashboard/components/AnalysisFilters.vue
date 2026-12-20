<script setup lang="ts">
import type { Option } from './useFilterOptions';
import type { Preset } from '@/stores/filterMemory';
import { defaultPeople } from '@gitpulse/shared';
import { Bookmark, CalendarDays, SlidersHorizontal, X } from 'lucide-vue-next';
import { computed, defineAsyncComponent, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, Input, SelectField } from '@/components/ui';

import SelectionRail from '@/components/ui/SelectionRail.vue';
import { preferred, presets, snapshot, validSnapshot } from '@/stores/filterMemory';
import { useStatistics } from '../composables/useStatistics';
import FilterPicker from './FilterPicker.vue';

const props = defineProps<{
  issue: string
  projects: Option[]
  people: Option[]
  teams: string[]
  groups: string[]
  tags: string[]
}>();
const WorkspaceDate = defineAsyncComponent(() => import('@/components/WorkspaceDate.vue'));
const { filter, state } = useApp();
const { analysis, choices, selected, setPeriod, compare, custom, range, reset } = useStatistics();
const periods = [...choices.slice(0, -1), '14 天', '30 天', '90 天', '自定义', '自定义对比'];
const opened = ref(false);
const manage = ref(false);
const name = ref('');
const editing = ref('');
const saved = computed(() => presets.value.filter(p => validSnapshot(p) && p.name));
const exists = computed(() => saved.value.some(p => p.name === name.value.trim() && p.name !== editing.value));
const changed = computed(() => {
  const defaults = analysis ? saved.value.find(p => p.name === preferred.value) : undefined;
  const base = defaults?.filter ?? { ids: [], people: defaultPeople(state.config), team: '', group: '', tag: '' };
  return selected.value !== (defaults?.period ?? (analysis ? '30 天' : '今日')) || comparingChanged(defaults)
    || filter.team !== base.team || filter.group !== base.group || filter.tag !== base.tag
    || JSON.stringify(filter.ids) !== JSON.stringify(base.ids) || JSON.stringify(filter.people) !== JSON.stringify(base.people)
    || (selected.value === '自定义' && (defaults?.filter.from !== filter.from || defaults.filter.to !== filter.to));
});
function comparingChanged(defaults?: Preset) {
  return JSON.stringify(compare.value ? custom.value : []) !== JSON.stringify(defaults?.compare ?? []);
}
function load(p: Preset) {
  const item = snapshot(p.filter, p.period, p.compare);
  Object.assign(filter, item.filter);
  setPeriod(item.period);
  compare.value = !!item.compare.length;
  custom.value = item.compare;
  opened.value = false;
}
function save(update = false) {
  const title = name.value.trim();
  if (!title || exists.value)
    return;
  const item = { name: title, ...snapshot(filter, selected.value, compare.value ? custom.value : []) };
  if (!validSnapshot(item))
    return;
  if (editing.value) {
    presets.value = presets.value.map(p => p.name === editing.value ? (update ? item : { ...p, name: title }) : p);
    if (preferred.value === editing.value)
      preferred.value = title;
  }
  else {
    presets.value.push(item);
  }
  editing.value = name.value = '';
}
function remove(p: Preset) {
  presets.value = presets.value.filter(item => item.name !== p.name);
  if (preferred.value === p.name)
    preferred.value = '';
  if (editing.value === p.name)
    editing.value = name.value = '';
}

function currentScope() {
  const { ids, people, group, team, tag } = filter;
  return { ids: [...ids], people: [...people], group, team, tag };
}
const labels = { group: '项目分组', team: '团队', tag: '标签' };
const active = computed(() => (Object.keys(labels) as (keyof typeof labels)[]).filter(field => filter[field]));
const draft = ref(currentScope());
const comparing = ref(false);
const dates = ref<string[]>([]);
const invalid = computed(() => !dates.value[0] || !dates.value[1] || dates.value[0] > dates.value[1]);
function open(value: boolean) {
  opened.value = value;
  if (!value)
    return;
  manage.value = false;
  editing.value = name.value = '';
  draft.value = currentScope();
  comparing.value = compare.value;
  dates.value = [...range.value];
}
function choosePeriod(value: string) {
  if (value !== '自定义对比') {
    setPeriod(value);
    return;
  }
  open(true);
  comparing.value = true;
}
function clear() {
  Object.assign(draft.value, { ids: [], people: defaultPeople(state.config), tag: '', team: '', group: '' });
  comparing.value = false;
}
function apply() {
  if (comparing.value && invalid.value)
    return;
  Object.assign(filter, draft.value);
  custom.value = comparing.value ? [...dates.value] : [];
  compare.value = comparing.value;
  opened.value = false;
}
const summary = computed(() => [
  filter.ids.length === 1 ? props.projects.find(p => p.value === filter.ids[0])?.label || '1 个项目' : filter.ids.length ? `${filter.ids.length} 个项目` : '',
  filter.people.length === 1 ? (filter.people[0].startsWith('scope:team:') ? `团队 · ${filter.people[0].slice(11)}` : props.people.find(p => p.value === filter.people[0])?.label || '人员待确认') : filter.people.length ? `${filter.people.length} 项人员条件` : '',
  compare.value ? '自定义对比' : '',
].filter(Boolean).join(' · '));
</script>

<template>
  <div class="filters">
    <SelectField class="dates" :class="{ more: analysis && ['近七天', '14 天', '30 天', '90 天'].includes(selected) }" :searchable="false" aria-label="日期范围" :model-value="selected" :options="periods" @update:model-value="choosePeriod">
      <template #icon>
        <CalendarDays /><span v-if="analysis" class="more-label">更多日期</span>
      </template>
    </SelectField>
    <SelectionRail v-if="analysis" class="segment" aria-label="统计周期">
      <button
        v-for="n in [7, 14, 30, 90]"
        :key="n"
        :aria-pressed="selected === (n === 7 ? '近七天' : `${n} 天`)"
        @click="setPeriod(n === 7 ? '近七天' : `${n} 天`)"
      >
        {{ n }} 天
      </button>
    </SelectionRail>
    <div class="grow" /><Button :style="{ visibility: changed ? 'visible' : 'hidden' }" class="reset" variant="link" @click="reset">
      重置
    </Button>
    <Dialog :open="opened" @update:open="open">
      <DialogTrigger as-child>
        <Button variant="outline" aria-label="筛选" class="trigger" :title="summary || '筛选与对比'">
          <SlidersHorizontal /><span class="ellipsis">{{ summary || '筛选' }}{{ active.length ? ` · ${active.length}` : '' }}</span>
        </Button>
      </DialogTrigger>
      <DialogContent class="form-dialog">
        <template #header>
          <DialogTitle>筛选与对比</DialogTitle>
          <DialogDescription>{{ filter.from }} 至 {{ filter.to }} · 按作者时间统计</DialogDescription>
        </template>
        <Button class="manage" variant="link" @click="manage = !manage">
          <Bookmark />{{ manage ? '返回筛选条件' : `常用筛选 · ${saved.length}` }}
        </Button>
        <div v-if="manage" class="presets">
          <div v-for="p in saved" :key="p.name" class="toolbar">
            <Button class="grow" variant="outline" :title="p.name" @click="load(p)">
              <span class="ellipsis">{{ p.name }}</span>
            </Button>
            <Button variant="link" :aria-pressed="preferred === p.name" @click="preferred = preferred === p.name ? '' : p.name">
              {{ preferred === p.name ? '取消默认' : '设为分析默认' }}
            </Button>
            <Button variant="link" @click="editing = name = p.name">
              编辑
            </Button><Button variant="link" @click="remove(p)">
              删除
            </Button>
          </div>
          <label>{{ editing ? '编辑常用筛选' : '保存页面上已生效的筛选' }}<Input v-model="name" maxlength="36" placeholder="筛选名称" /></label>
          <small v-if="exists" class="danger">名称已存在</small>
        </div>
        <template v-else>
          <div class="fields">
            <div><span>项目</span><FilterPicker v-model="draft.ids" label="项目" :options="projects" /></div>
            <div><span>人员</span><FilterPicker v-model="draft.people" label="人员" :options="people" /></div>
            <div><span>项目分组</span><SelectField v-model="draft.group" aria-label="分组" :options="[{ label: '全部分组', value: '' }, ...groups]" /></div>
            <div><span>所属团队</span><SelectField v-model="draft.team" aria-label="团队" :options="[{ label: '全部团队', value: '' }, ...teams]" /></div>
            <div><span>标签</span><SelectField v-model="draft.tag" aria-label="标签" :options="[{ label: '全部标签', value: '' }, ...tags]" /></div>
          </div>
          <div class="compare">
            <label><Checkbox v-model="comparing" />自定义对比</label>
            <div v-if="comparing" class="toolbar">
              <WorkspaceDate v-model="dates[0]" label="对比开始日期" />至<WorkspaceDate v-model="dates[1]" label="对比结束日期" />
              <span v-if="invalid" role="alert" class="danger">结束日期不能早于开始日期，例如 12 月 1 日至 12 月 7 日</span>
            </div>
          </div>
        </template>
        <template #footer>
          <template v-if="manage">
            <Button variant="outline" @click="manage = false">
              返回
            </Button>
            <Button v-if="editing" variant="outline" :disabled="!name.trim() || exists" @click="save(true)">
              用当前条件更新
            </Button>
            <Button :disabled="!name.trim() || exists" @click="save()">
              {{ editing ? '重命名' : '保存常用筛选' }}
            </Button>
          </template><template v-else>
            <Button variant="link" @click="clear">
              清空条件
            </Button>
            <span class="grow" />
            <Button variant="outline" @click="opened = false">
              取消
            </Button>
            <Button :disabled="comparing && invalid" @click="apply">
              应用筛选
            </Button>
          </template>
        </template>
      </DialogContent>
    </Dialog>
  </div>
  <small v-if="issue" role="status" class="danger">{{ issue }}，请调整筛选</small><div v-if="active.length" class="applied">
    <Button v-for="field in active" :key="field" variant="link" :aria-label="`移除${labels[field]} ${filter[field]}`" :title="filter[field]" @click="filter[field] = ''">
      <span class="ellipsis">{{ labels[field] }} · {{ filter[field] }}</span><X :size="13" />
    </Button>
  </div>
  <div v-if="selected === '自定义'" class="toolbar range">
    统计区间<WorkspaceDate v-model="filter.from" label="开始日期" />至<WorkspaceDate v-model="filter.to" label="结束日期" />
    <span v-if="!filter.from || !filter.to || filter.from > filter.to" role="alert" class="danger">请选择有效日期，结束日期不能早于开始日期</span>
  </div>
</template>

<style scoped>
.manage {
  justify-self: start;
}
.presets {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.presets .toolbar {
  min-width: 0;
  flex-wrap: wrap;
}
.presets .grow {
  min-width: 0;
  max-width: 180px;
}
.presets label {
  display: grid;
  gap: 8px;
  font-size: 13px;
  color: var(--sub);
}
.filters .dates {
  width: 112px;
  flex-shrink: 0;
}
.more-label {
  display: none;
}
@container (min-width:711px) {
  .filters .more .more-label {
    display: inline;
  }
  .filters .more :deep([data-slot='select-value']) {
    display: none !important;
  }
}
.filters .segment {
  flex-shrink: 0;
}
.applied {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  margin-top: -8px;
}
.applied button {
  max-width: min(100%, 210px);
  font-size: 12px;
  color: var(--sub);
}
.filters {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.filters .trigger {
  min-width: 0;
  max-width: 30%;
  flex-shrink: 1;
}
.fields {
  display: grid;
  gap: 12px;
}
.fields > div {
  display: grid;
  grid-template-columns: 82px minmax(0, 1fr);
  align-items: center;
  font-size: 13px;
  color: var(--sub);
}
.fields :deep([data-slot='select-trigger']) {
  width: 100%;
  max-width: 100%;
  justify-content: space-between;
}
.compare {
  display: grid;
  border-top: var(--hairline) solid var(--color-border);
  padding-top: 15px;
  gap: 12px;
}
.compare,
.range {
  font-size: 13px;
}
@container (max-width: 710px) {
  .filters .segment {
    display: none;
  }
  .filters .trigger {
    max-width: 48%;
  }
}
@container (max-width: 340px) {
  .filters {
    gap: 4px;
  }
  .filters .reset {
    padding-inline: 3px;
    flex: none;
  }
  .filters .trigger {
    padding-inline: 6px;
  }
}
</style>
