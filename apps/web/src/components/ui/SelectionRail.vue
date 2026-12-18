<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core';
import { onMounted, onUpdated, ref } from 'vue';

const rail = ref<HTMLElement>();
function syncIndicator() {
  const el = rail.value;
  if (!el)
    return;
  const selected = el.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
  el.toggleAttribute('data-selected', !!selected);
  if (!selected)
    return;
  el.style.setProperty('--start', `${selected.offsetLeft}px`);
  el.style.setProperty('--width', `${selected.offsetWidth}px`);
}
onMounted(syncIndicator);
onUpdated(syncIndicator);
useResizeObserver(rail, syncIndicator);
</script>

<template>
  <div ref="rail" role="group">
    <slot />
  </div>
</template>
