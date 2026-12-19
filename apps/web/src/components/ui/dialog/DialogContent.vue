<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { X } from 'lucide-vue-next';
import { DialogContent as Content, DialogClose, DialogOverlay, DialogPortal } from 'reka-ui';
import { cn } from '@/lib/utils';
import DialogFooter from './DialogFooter.vue';
import DialogHeader from './DialogHeader.vue';

defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{ class?: HTMLAttributes['class'], showClose?: boolean }>(),
  { showClose: true },
);
</script>

<template>
  <DialogPortal>
    <DialogOverlay
      class="fixed inset-0 z-35"
      data-slot="dialog-overlay"
    />
    <Content
      v-bind="$attrs"
      data-slot="dialog-content"
      :class="
        cn(
          'dialog fixed left-1/2 top-1/2 z-40 grid max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 outline-none',
          $slots.header && 'framed',
          props.class,
        )
      "
    >
      <template v-if="$slots.header">
        <DialogHeader class="dialog-heading">
          <slot name="header" />
        </DialogHeader>
        <div class="dialog-body">
          <slot />
        </div>
        <DialogFooter v-if="$slots.footer" class="dialog-actions">
          <slot name="footer" />
        </DialogFooter>
      </template>
      <slot v-else />
      <DialogClose v-if="showClose" aria-label="关闭" data-slot="dialog-close" class="icon absolute!">
        <X />
      </DialogClose>
    </Content>
  </DialogPortal>
</template>
