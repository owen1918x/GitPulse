<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { Check, Minus } from 'lucide-vue-next';
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui';
import { cn } from '@/lib/utils';

const props = defineProps<{
  class?: HTMLAttributes['class']
  defaultValue?: boolean | 'indeterminate'
}>();
const checked = defineModel<boolean | 'indeterminate'>();
</script>

<template>
  <CheckboxRoot
    v-model="checked"
    :default-value="defaultValue"
    data-slot="checkbox"
    :class="cn('peer shrink-0 align-middle', props.class)"
  >
    <CheckboxIndicator class="grid place-items-center">
      <slot><Minus class="partial" /><Check class="checked" /></slot>
    </CheckboxIndicator>
  </CheckboxRoot>
</template>

<style scoped>
[data-slot='checkbox'] {
  width: 18px;
  height: 18px;
  min-height: 0;
  padding: 0;
  border-radius: var(--radius-xs);
  border: 1px solid light-dark(var(--gray-fixed-200), var(--gray-fixed-500));
  background: transparent;
  transition:
    background-color var(--transition-duration-basic) ease,
    border-color var(--transition-duration-basic) ease;
}
[data-slot='checkbox']:not(:disabled):hover {
  border-color: var(--color-text-secondary);
}
[data-slot='checkbox']:is([data-state='checked'], [data-state='indeterminate']) {
  background: var(--gray-900);
  border-color: var(--gray-900);
  color: var(--color-text-inverse);
}
[data-slot='checkbox'] svg {
  width: 13px;
  height: 13px;
  stroke-width: 2.75;
}
[data-state='indeterminate'] .checked,
[data-state='checked'] .partial {
  display: none;
}
</style>
