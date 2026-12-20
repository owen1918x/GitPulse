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
      class="repo"
      :class="{ 'repo-wide': wide }"
      @open-auto-focus="remember"
      @close-auto-focus="restore"
      @pointer-down-outside.prevent
    >
      <template #header>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>{{ description }}</DialogDescription>
      </template>
      <slot />
      <template v-if="$slots.footer" #footer>
        <slot name="footer" />
      </template>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
:global(.dialog.repo-wide) {
  width: min(830px, 94vw);
}
</style>
