<script setup lang="ts">
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui';

defineProps<{ open: boolean, title: string, description: string, wide?: boolean }>();
defineEmits<{ close: [] }>();
let opener: HTMLElement | null;
function remember() {
  opener
    = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null;
}
function restore(event: Event) {
  event.preventDefault();
  const target = opener?.isConnected
    ? opener
    : document.querySelector<HTMLElement>('.repo .page-head .primary');
  target?.focus({ preventScroll: true });
}
</script>

<template>
  <Dialog
    :open="open"
    @update:open="
      value => {
        if (!value) $emit('close');
      }
    "
  >
    <DialogContent
      class="repo stack"
      :class="[wide ? 'w-[min(830px,94vw)]!' : '']"
      @open-auto-focus="remember"
      @close-auto-focus="restore"
      @pointer-down-outside.prevent
    >
      <DialogTitle class="pr-9 text-base font-semibold wrap-anywhere">
        {{ title }}
      </DialogTitle>
      <DialogDescription class="muted small wrap-anywhere">
        {{ description }}
      </DialogDescription>
      <slot />
    </DialogContent>
  </Dialog>
</template>
