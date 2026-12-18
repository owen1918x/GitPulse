<script setup lang="ts">
import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
} from './number-field';

defineProps<{ label: string, min: number, max?: number, step?: number }>();
const count = defineModel<number>({ required: true });
function change(n?: number) {
  if (n !== undefined && Number.isFinite(n))
    count.value = n;
}
</script>

<template>
  <NumberField
    class="count"
    :model-value="count"
    :min="min"
    :max="max"
    :step="step ?? 1"
    :format-options="{ useGrouping: false }"
    keep-value-on-unparsable-input disable-wheel-change
    @update:model-value="change"
  >
    <NumberFieldContent>
      <NumberFieldDecrement :aria-label="`减少${label}`" />
      <NumberFieldInput :aria-label="label" />
      <NumberFieldIncrement :aria-label="`增加${label}`" />
    </NumberFieldContent>
  </NumberField>
</template>

<style scoped>
.count {
  width: 126px;
  max-width: 100%;
  min-width: 100px;
}
.count input {
  padding-inline: 30px;
  width: 100%;
  text-align: center;
  height: 34px;
  font-variant-numeric: tabular-nums;
}
.count button {
  position: absolute;
  top: 50%;
  translate: 0 -50%;
  width: 28px;
  min-height: 28px;
  padding: 0;
  background: transparent;
  border: 0;
  color: var(--sub);
}
.count button:hover:not(:disabled) {
  background: var(--soft);
  color: var(--ink);
}
.count [data-slot='increment'] {
  right: 3px;
}
.count [data-slot='decrement'] {
  left: 3px;
}
.count :deep(svg) {
  width: 14px;
  height: 14px;
}
</style>
