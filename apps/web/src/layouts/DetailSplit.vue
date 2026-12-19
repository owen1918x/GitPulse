<script setup lang="ts">
import { useElementSize, useMediaQuery, useStorage } from '@vueuse/core';
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { detailsHidden } from './desktop';

const route = useRoute();
const width = useStorage(`gp-detail-${route.path}`, 0);
const root = ref<HTMLElement>();
const detail = ref<HTMLElement>();
const { width: renderedWidth } = useElementSize(detail, undefined, { box: 'border-box' });
const small = useMediaQuery('(max-width: 1000px)');
const dragging = ref(false);
const size = computed(() =>
  width.value
    ? `${width.value}px`
    : route.path === '/reports'
      ? '282px'
      : 'clamp(302px,24vw,380px)',
);
function resize(value: number) {
  width.value = Math.max(272, Math.min(440, value));
}
function move(e: PointerEvent) {
  if (dragging.value && root.value)
    resize(root.value.getBoundingClientRect().right - e.clientX);
}
</script>

<template>
  <div
    ref="root"
    class="split"
    :class="{ dragging, full: detailsHidden && !small }"
    :style="{ '--detail-width': size }"
  >
    <div class="split-body">
      <slot />
    </div>
    <template v-if="!detailsHidden || small">
      <div
        v-if="!small"
        class="handle"
        role="separator"
        tabindex="0"
        aria-label="详情面板宽度"
        :aria-valuenow="Math.round(renderedWidth)"
        :aria-valuemin="272"
        :aria-valuemax="440"
        aria-orientation="vertical"
        title="拖动调整宽度，双击或按 Home 重置"
        @pointerdown="
          dragging = true;
          ($event.currentTarget as HTMLElement).setPointerCapture($event.pointerId);
        "
        @pointermove="move"
        @lostpointercapture="dragging = false"
        @dblclick="width = 0"
        @keydown.left.prevent="resize((detail?.offsetWidth || 0) + 20)"
        @keydown.right.prevent="resize((detail?.offsetWidth || 0) - 20)"
        @keydown.home.prevent="width = 0"
      />
      <aside ref="detail" class="split-detail">
        <slot name="detail" />
      </aside>
    </template>
  </div>
</template>

<style scoped>
.split {
  position: relative;
  display: grid;
  flex: 1;
  min-height: 0;
  --size: min(var(--detail-width), 40%);
  grid-template-columns: minmax(0, 1fr) var(--size);
}
.full {
  grid-template-columns: minmax(0, 1fr);
}
.split-body,
.split-detail {
  min-width: 0;
  overflow: auto;
  scrollbar-width: thin;
}
.split-detail {
  padding: 24px;
  border-left: 1px solid var(--line);
  background: light-dark(#fcfcfe, #17181c);
  animation: appear 130ms var(--ease-out);
}
.handle {
  position: absolute;
  z-index: 4;
  width: 9px;
  right: var(--size);
  transform: translateX(50%);
  height: 100%;
  cursor: col-resize;
  touch-action: none;
}
.handle:is(:focus-visible, :hover),
.dragging .handle {
  background: linear-gradient(to right, transparent 3px, var(--blue) 3px 5px, transparent 5px);
}
.dragging {
  user-select: none;
}
@media (max-width: 1000px) {
  .split {
    display: block;
  }
  .split-detail {
    border-left: 0;
    border-top: 1px solid var(--line);
  }
  .split-body,
  .split-detail {
    overflow: visible;
  }
}
</style>
