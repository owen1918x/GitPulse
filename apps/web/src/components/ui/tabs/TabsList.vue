<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { TabsList as List } from 'reka-ui';
import { cn } from '@/lib/utils';

const props = defineProps<{ class?: HTMLAttributes['class'] }>();
</script>

<template>
  <List
    data-slot="tabs-list"
    :class="
      cn(
        'inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-[var(--hover)] p-1 data-[orientation=vertical]:flex-col',
        props.class,
      )
    "
  >
    <slot />
  </List>
</template>
