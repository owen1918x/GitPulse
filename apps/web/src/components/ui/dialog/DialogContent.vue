<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { X } from 'lucide-vue-next';
import { DialogContent as Content, DialogClose, DialogOverlay, DialogPortal } from 'reka-ui';
import { cn } from '@/lib/utils';

defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{ class?: HTMLAttributes['class'], showClose?: boolean }>(),
  { showClose: true },
);
</script>

<template>
  <DialogPortal>
    <DialogOverlay
      class="fixed inset-0 z-35 bg-[#09191f60] backdrop-blur-[2px]"
      data-slot="dialog-overlay"
    />
    <Content
      v-bind="$attrs"
      data-slot="dialog-content"
      :class="
        cn(
          'dialog fixed left-1/2 top-1/2 z-40 grid max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 outline-none',
          props.class,
        )
      "
    >
      <slot />
      <DialogClose v-if="showClose" aria-label="关闭" class="icon absolute! top-3 right-3">
        <X />
      </DialogClose>
    </Content>
  </DialogPortal>
</template>
