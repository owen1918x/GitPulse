<script setup lang="ts">
import type { PrimitiveProps } from 'reka-ui';
import type { HTMLAttributes } from 'vue';
import type { ButtonVariants } from './variants';
import { Primitive } from 'reka-ui';
import { cn } from '@/lib/utils';
import { buttonVariants } from './variants';

interface Props extends PrimitiveProps {
  variant?: ButtonVariants['variant']
  tone?: ButtonVariants['tone']
  size?: ButtonVariants['size']
  /** Square button sized to the control height, for icon-only actions. */
  uniform?: boolean
  pill?: boolean
  squircle?: boolean
  class?: HTMLAttributes['class']
}
const props = withDefaults(defineProps<Props>(), { as: 'button' });
</script>

<template>
  <Primitive
    :as="as"
    :as-child="asChild"
    data-slot="button"
    :data-variant="variant ?? 'solid'"
    :data-uniform="uniform || undefined"
    :data-pill="pill || undefined"
    :data-squircle="squircle || undefined"
    :class="cn(buttonVariants({ variant, tone, size, uniform, pill }), props.class)"
  >
    <slot />
  </Primitive>
</template>
