<script setup lang="ts" generic="T extends string | number">
import { computed } from 'vue';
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
const props = defineProps<{
  modelValue?: T
  options: readonly (T | { label: string, value: T, disabled?: boolean })[]
  placeholder?: string
  groupLabel?: string
  disabled?: boolean
}>();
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
        : { value: option, label: String(option), disabled: false };
    return { ...item, key: keyOf(item.value) };
  }),
);
const selected = computed(() => items.value.find(item => item.value === props.modelValue));
function choose(key: unknown) {
  const item = items.value.find(option => option.key === key);
  if (item && !item.disabled)
    emit('update:modelValue', item.value);
}
</script>

<template>
  <Select
    :model-value="selected?.key ?? ''"
    :disabled="disabled || !items.length"
    @update:model-value="choose"
  >
    <SelectTrigger v-bind="$attrs">
      <slot name="icon" />
      <SelectValue :placeholder="placeholder || '请选择'">
        {{ selected?.label }}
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
          {{ item.label }}
        </SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>
</template>
