<script setup lang="ts">
import type { AlertDialogContentEmits, AlertDialogContentProps } from 'reka-ui';
import type { HTMLAttributes } from 'vue';
import { reactiveOmit } from '@vueuse/core';
import {
  AlertDialogContent,
  AlertDialogOverlay,
  AlertDialogPortal,
  useForwardPropsEmits,
} from 'reka-ui';
import { cn } from '@/lib/utils';

defineOptions({
  inheritAttrs: false,
});

const props = defineProps<AlertDialogContentProps & { class?: HTMLAttributes['class'] }>();
const emits = defineEmits<AlertDialogContentEmits>();

const delegatedProps = reactiveOmit(props, 'class');

const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <AlertDialogPortal>
    <AlertDialogOverlay
      data-slot="alert-dialog-overlay"
      class="fixed inset-0 z-60 bg-black/35 backdrop-blur-[2px]"
    />
    <AlertDialogContent
      data-slot="alert-dialog-content"
      v-bind="{ ...$attrs, ...forwarded }"
      :class="
        cn(
          'bg-[var(--paper)] border-[var(--line)] fixed top-[50%] left-[50%] z-60 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border p-6 shadow-lg duration-200 sm:max-w-lg',
          props.class,
        )
      "
    >
      <slot />
    </AlertDialogContent>
  </AlertDialogPortal>
</template>

<style scoped>
:global([data-slot='alert-dialog-content']) {
  animation: pop 0.17s var(--ease-out);
}
:global([data-slot='alert-dialog-overlay']) {
  animation: appear 0.14s ease-out;
}
:global([data-slot='alert-dialog-content'][data-state='closed']) {
  animation: pop 0.105s ease-in reverse;
}
:global([data-slot='alert-dialog-overlay'][data-state='closed']) {
  animation: appear 0.105s ease-in reverse;
}
</style>
