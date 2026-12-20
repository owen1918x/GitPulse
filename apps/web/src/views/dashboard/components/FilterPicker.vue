<script setup lang="ts">
import type { Option } from './useFilterOptions';
import { ChevronDown } from 'lucide-vue-next';
import { computed, ref } from 'vue';

import { Button, Checkbox, Input, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';

const props = defineProps<{ label: string, options: Option[], direct?: boolean, fallbackLabel?: string }>();
const model = defineModel<string[]>({ required: true });
const opened = ref(false);
const pending = ref<string[]>([]);
const term = ref('');
const original = ref(new Set<string>());
const empty = ref(false);
const selected = computed({
  get: () => pending.value,
  set: (v: string[]) => {
    pending.value = v;
    empty.value = !v.length;
  },
});
function open(value: boolean) {
  opened.value = value;
  if (value) {
    term.value = '';
    pending.value = [...model.value];
    original.value = new Set(model.value);
    empty.value = false;
  }
}
function all() {
  selected.value = [];
  empty.value = false;
}
function apply() {
  if (empty.value)
    return;
  model.value = [...pending.value];
  opened.value = false;
}
const inheritedTeam = computed(() => props.label === '人员' ? selected.value.find(s => s.startsWith('scope:team:'))?.slice(11) : undefined);
function manualValues() {
  return inheritedTeam.value ? selected.value.filter(s => !s.startsWith('scope:team:')) : selected.value;
}
const matches = computed(() => {
  const terms = term.value.toLowerCase().trim().split(/\s+/);
  return props.options.filter((item) => {
    const text = [item.label, item.description, item.keywords].join(' ').toLowerCase();
    return terms.every(t => text.includes(t));
  }).sort((a, b) => Number(original.value.has(b.value)) - Number(original.value.has(a.value)));
});
const selectable = computed(() => matches.value.filter(o => !o.scope).map(o => o.value));
function selectMatches() {
  selected.value = [...new Set([...manualValues(), ...selectable.value])];
}
const caption = computed(() => {
  if (!model.value.length)
    return `全部${props.label}`;
  if (model.value.length > 1)
    return `已选 ${model.value.length} 项`;
  if (props.label === '人员' && model.value[0].startsWith('scope:team:'))
    return `团队 · ${model.value[0].slice(11)}`;
  return props.options.find(item => item.value === model.value[0])?.label ?? props.fallbackLabel ?? `请检查${props.label}`;
});
function toggle(value: string) {
  selected.value = selected.value.includes(value)
    ? selected.value.filter(item => item !== value)
    : [...manualValues(), value];
}
function onEnter(e: KeyboardEvent) {
  if (e.isComposing)
    return;
  e.preventDefault();
  apply();
}
</script>

<template>
  <Popover :open="opened" @update:open="open">
    <PopoverTrigger as-child>
      <Button type="button" variant="outline" class="picker" :aria-label="direct ? `筛选${label}` : label" :title="caption">
        <span class="ellipsis">{{ caption }}</span>
        <ChevronDown :size="14" />
      </Button>
    </PopoverTrigger>
    <PopoverContent class="filter-menu" :aria-label="`选择${label}`" :collision-padding="12">
      <Input v-model="term" type="search" :aria-label="`搜索${label}`" :placeholder="`搜索${label}`" @keydown.enter="onEnter" />
      <div class="toolbar">
        <Button variant="link" @click="all">
          全部{{ label }}
        </Button><span class="grow" /><Button variant="link" :disabled="!selectable.length" @click="selectMatches">
          全选当前结果
        </Button>
      </div><div class="results">
        <p v-if="inheritedTeam" class="muted">
          当前为团队「{{ inheritedTeam }}」，选择人员将替换此范围。
        </p>
        <label v-for="item in matches" :key="item.value">
          <Checkbox :aria-label="item.label" :model-value="selected.includes(item.value)" @update:model-value="toggle(item.value)" />
          <span>{{ item.label }}<small v-if="item.description">{{ item.description }}</small></span>
        </label>
        <p v-if="!matches.length" class="muted">
          没有匹配的{{ label }}
        </p>
      </div>
      <div class="toolbar">
        <span class="grow muted">{{ !selected.length && !empty ? `全部${label}` : `已选 ${selected.length} 项` }}</span>
        <Button variant="link" :disabled="!selected.length" @click="selected = []">
          清空
        </Button>
        <Button variant="outline" @click="opened = false">
          取消
        </Button><Button :disabled="empty" @click="apply">
          {{ direct ? '应用' : '确定' }}
        </Button>
      </div>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
button.picker {
  justify-content: space-between;
  width: 100%;
  flex-shrink: 1;
  min-width: 0;
  font-weight: 400;
}
.picker svg,
small {
  color: var(--sub);
}
:global(.filter-menu[data-slot='popover-content']) {
  width: min(340px, calc(100vw - 24px));
  max-height: min(420px, var(--reka-popover-content-available-height));
  padding: 9px;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  gap: 7px;
  overflow: auto;
}
.results {
  min-height: 60px;
  overflow: auto;
  overscroll-behavior: contain;
}
.results label {
  display: flex;
  padding: 7px;
  gap: 9px;
  overflow-wrap: anywhere;
  border-radius: var(--radius-sm);
  font-size: 13px;
}
.results label:hover,
.results label:focus-within {
  background: var(--soft);
}
small {
  display: block;
  font-size: 12px;
}
.toolbar {
  flex-wrap: wrap;
  font-size: 12px;
  border-top: var(--hairline) solid var(--color-border);
  padding: 4px 6px 0;
}
</style>
