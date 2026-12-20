<script setup lang="ts">
import type { TooltipContentProps } from 'reka-ui';
import Tooltip from './Tooltip.vue';
import TooltipContent from './TooltipContent.vue';
import TooltipTrigger from './TooltipTrigger.vue';

withDefaults(defineProps<{
  label: string
  shortcut?: string
  side?: TooltipContentProps['side']
}>(), { side: 'bottom' });
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <slot />
    </TooltipTrigger>
    <TooltipContent :side="side" :side-offset="6">
      {{ label }}<kbd v-if="shortcut">{{ shortcut }}</kbd>
    </TooltipContent>
  </Tooltip>
</template>
