<script setup lang="ts" generic="T extends string">
import SelectionRail from './SelectionRail.vue';

export interface SegmentOption<V extends string = string> {
  label: string
  value: V
  disabled?: boolean
}

defineProps<{
  options: SegmentOption<T>[]
  ariaLabel?: string
}>();

const model = defineModel<T>({ required: true });
</script>

<template>
  <SelectionRail class="segment" :aria-label="ariaLabel">
    <button
      v-for="item in options"
      :key="item.value"
      type="button"
      :disabled="item.disabled"
      :aria-pressed="model === item.value"
      @click="model = item.value"
    >
      {{ item.label }}
    </button>
  </SelectionRail>
</template>
