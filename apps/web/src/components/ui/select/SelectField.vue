<script setup lang="ts" generic="T extends string | number">
import { Check, ChevronDown } from 'lucide-vue-next';
import { computed, nextTick, ref, useId, watch } from 'vue';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from './index';

defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<{
  modelValue?: T
  options: readonly (T | { label: string, value: T, disabled?: boolean, description?: string })[]
  placeholder?: string
  groupLabel?: string
  disabled?: boolean
  searchable?: boolean
}>(), { searchable: undefined });
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
// Reka reserves "" for clearing the selection. Encode the type too, so 0 and "0" stay distinct.
function keyOf(value: T) {
  return `${typeof value}:${value}`;
}
const items = computed(() =>
  props.options.map((option) => {
    const item
      = typeof option === 'object'
        ? option
        : { value: option, label: String(option), disabled: false, description: undefined };
    return { ...item, key: keyOf(item.value) };
  }),
);
const selected = computed(() => items.value.find(item => item.value === props.modelValue));
function choose(key: unknown) {
  const item = items.value.find(option => option.key === key);
  if (item && !item.disabled)
    emit('update:modelValue', item.value);
}
const menu = ref(false);
const term = ref('');
const cursor = ref(0);
const listId = useId();
const visible = computed(() => {
  const tokens = term.value.trim().toLowerCase().split(/\s+/);
  return items.value.filter(o => tokens.every(t => [o.label, o.description].join(' ').toLowerCase().includes(t)));
});
function reveal() {
  void nextTick(() => document.getElementById(`${listId}-${cursor.value}`)?.scrollIntoView({ block: 'nearest' }));
}
function move(direction: number) {
  for (let i = 1; i <= visible.value.length; i++) {
    const n = (cursor.value + direction * i + visible.value.length) % visible.value.length;
    if (!visible.value[n].disabled) {
      cursor.value = n;
      reveal();
      return;
    }
  }
}
function pick(index: number) {
  const item = visible.value[index];
  if (!item || item.disabled)
    return;
  choose(item.key);
  menu.value = false;
}
watch(menu, (open) => {
  if (!open)
    return;
  term.value = '';
  cursor.value = Math.max(0, items.value.findIndex(o => o.value === props.modelValue));
  reveal();
});
watch(term, (v) => {
  if (v)
    cursor.value = Math.max(0, visible.value.findIndex(o => !o.disabled));
  reveal();
});
</script>

<template>
  <Popover v-if="searchable ?? items.length >= 8" v-model:open="menu">
    <PopoverTrigger as-child>
      <button type="button" role="combobox" data-slot="select-trigger" data-size="default" class="search-trigger" :title="selected?.description" :disabled="disabled || !items.length" v-bind="$attrs" aria-haspopup="listbox" :aria-controls="listId" @keydown.down.prevent="menu = true">
        <slot name="icon" /><span data-slot="select-value">{{ selected?.label ?? placeholder ?? '请选择' }}<small v-if="selected?.description"> · {{ selected.description }}</small></span><ChevronDown :size="14" />
      </button>
    </PopoverTrigger>
    <PopoverContent class="select-search-panel" align="start" :collision-padding="10">
      <input v-model="term" type="search" aria-label="搜索选项" placeholder="搜索选项" :aria-controls="listId" :aria-activedescendant="`${listId}-${cursor}`" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter="e => { if (!e.isComposing){ e.preventDefault();pick(cursor) } }">
      <div :id="listId" role="listbox" :aria-label="groupLabel || '可用选项'" class="choices">
        <button v-for="(o, i) in visible" :id="`${listId}-${i}`" :key="o.key" type="button" role="option" :aria-selected="o.key === selected?.key" :disabled="o.disabled" :class="{ active: cursor === i }" tabindex="-1" @mousemove="cursor = i" @click="pick(i)">
          <span class="option-info">{{ o.label }}<small v-if="o.description">{{ o.description }}</small></span><Check v-if="o.key === selected?.key" :size="14" />
        </button>
        <p v-if="!visible.length" class="muted">
          没有匹配的选项
        </p>
      </div>
    </PopoverContent>
  </Popover>
  <Select
    v-else
    :model-value="selected?.key ?? ''"
    :disabled="disabled || !items.length"
    @update:model-value="choose"
  >
    <SelectTrigger :title="selected?.description" v-bind="$attrs">
      <slot name="icon" />
      <SelectValue :placeholder="placeholder || '请选择'">
        {{ selected?.label }}<span v-if="selected?.description" class="muted"> · {{ selected.description }}</span>
      </SelectValue>
    </SelectTrigger>
    <SelectContent :collision-padding="10">
      <SelectGroup>
        <SelectLabel v-if="groupLabel">
          {{ groupLabel }}
        </SelectLabel>
        <SelectItem
          v-for="item in items"
          :key="item.key"
          :value="item.key"
          :disabled="item.disabled"
          :text-value="item.label"
        >
          <span v-if="item.description" class="option-info">
            <span>{{ item.label }}</span>
            <small>{{ item.description }}</small>
          </span>
          <template v-else>
            {{ item.label }}
          </template>
        </SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>
</template>

<style scoped>
button.search-trigger {
  display: flex;
  align-items: center;
  max-width: 100%;
  width: fit-content;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 0 10px;
  height: var(--control-h, 32px);
  font-size: 13px;
  white-space: nowrap;
  color: var(--ink);
}
.search-trigger small,
.choices small {
  color: var(--sub);
}
:global(.select-search-panel[data-slot='popover-content']) {
  width: min(max(240px, var(--reka-popover-trigger-width)), calc(100vw - 22px));
  max-height: min(350px, var(--reka-popover-content-available-height));
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.select-search-panel input {
  width: 100%;
  flex-shrink: 0;
}
.choices {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
.choices button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  text-align: left;
  border: 0;
  width: 100%;
  color: var(--ink);
  background: transparent;
  padding: 7px 8px;
  white-space: normal;
  overflow-wrap: anywhere;
  font: inherit;
  border-radius: 5px;
}
.choices button.active {
  background: var(--soft);
}
.choices button[aria-selected='true'] {
  color: var(--blue);
}
.choices p {
  padding: 8px;
}

.option-info {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.option-info small {
  line-height: 1.45;
  font-weight: 400;
  overflow-wrap: anywhere;
}
</style>
