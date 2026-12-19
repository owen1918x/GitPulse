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
  width: 16px;
  height: 16px;
  min-height: 0;
  padding: 0;
  border-radius: 4px;
  border-color: color-mix(in srgb, var(--sub) 64%, var(--edge));
}
[data-slot='checkbox']:not(:disabled):hover {
  border-color: var(--blue);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--blue) 10%, transparent);
}
[data-slot='checkbox']:is([data-state='checked'], [data-state='indeterminate']) {
  background: var(--blue);
  border-color: var(--blue);
  color: var(--surface);
}
[data-slot='checkbox'] svg {
  width: 13px;
  height: 13px;
  stroke-width: 3;
}
[data-state='indeterminate'] .checked,
[data-state='checked'] .partial {
  display: none;
}
</style>
