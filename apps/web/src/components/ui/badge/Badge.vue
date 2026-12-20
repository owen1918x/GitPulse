<script setup lang="ts">
import type { PrimitiveProps } from 'reka-ui';
import type { HTMLAttributes } from 'vue';
import { cva } from 'class-variance-authority';
import { Primitive } from 'reka-ui';
import { cn } from '@/lib/utils';

const props = withDefaults(
  defineProps<
    PrimitiveProps & {
      class?: HTMLAttributes['class']
      variant?: 'default' | 'outline' | 'secondary' | 'destructive'
    }
  >(),
  { as: 'span' },
);
const variants = cva('pill whitespace-nowrap', {
  variants: {
    variant: {
      default: '',
      secondary: 'bg-[var(--hover)]! text-[var(--muted)]!',
      outline: 'border border-[var(--color-border)] bg-transparent! text-[var(--ink)]!',
      destructive: 'text-[var(--danger)]! bg-[color-mix(in_srgb,var(--danger)_9%,transparent)]!',
    },
  },
  defaultVariants: { variant: 'default' },
});
</script>

<template>
  <Primitive
    :as="as"
    :as-child="asChild"
    data-slot="badge"
    :class="cn(variants({ variant }), props.class)"
  >
    <slot />
  </Primitive>
</template>
