<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { TabsTrigger as Trigger } from 'reka-ui';
import { cn } from '@/lib/utils';

const props = defineProps<{ value: string | number, class?: HTMLAttributes['class'] }>();
</script>

<template>
  <Trigger data-slot="tabs-trigger" :value="value" :class="cn('whitespace-nowrap', props.class)">
    <slot />
  </Trigger>
</template>

<style scoped>
[data-slot='tabs-trigger'] {
  min-height: 30px;
  border: 1px solid transparent;
  background: transparent;
  padding: 4px 10px;
  color: var(--muted);
}
[data-slot='tabs-trigger'][data-state='active'] {
  border-color: var(--color-border);
  color: var(--ink);
  background: var(--surface);
  box-shadow: var(--shadow);
}
</style>
