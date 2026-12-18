<script setup lang="ts">
import type { Chart } from '@antv/g2';
import { useMutationObserver, usePreferredReducedMotion, useResizeObserver } from '@vueuse/core';
import { onBeforeUnmount, ref, watch } from 'vue';
import { disposeChart } from '@/components/charts/disposeChart';

const props = defineProps<{ values: number[], color: string }>();
const target = ref<HTMLDivElement>();
const motion = usePreferredReducedMotion();
let visible = false;
let chart: Chart | undefined;
let generation = 0;
async function render() {
  const id = ++generation;
  if (!visible)
    return;
  const { Chart } = await import('@antv/g2');
  if (id !== generation || !target.value)
    return;
  disposeChart(chart, target.value);
  const color = getComputedStyle(document.documentElement).getPropertyValue(props.color).trim();
  chart = new Chart({ container: target.value, autoFit: true, inset: 0, margin: 0, padding: 2 });
  chart.axis(false).legend(false).interaction('tooltip', false);
  if (motion.value === 'reduce')
    chart.animate(false);
  else chart.animate({ enter: { duration: 320 } });
  chart.data(props.values.map((value, index) => ({ index, value })));
  chart.scale('y', { domain: [0, Math.max(1, ...props.values)] });
  chart
    .area()
    .encode('x', 'index')
    .encode('y', 'value')
    .style('fill', color)
    .style('fillOpacity', 0.1);
  chart
    .line()
    .encode('x', 'index')
    .encode('y', 'value')
    .style('stroke', color)
    .style('lineWidth', 1.8);
  await chart.render();
}
// The metrics container hides sparklines on narrow layouts. G2 handles positive resizes itself.
useResizeObserver(target, ([entry]) => {
  const { width, height } = entry.contentRect;
  const next = width > 0 && height > 0;
  if (visible === next)
    return;
  visible = next;
  if (visible) {
    void render();
    return;
  }
  dispose();
});
watch([() => props.values.join(','), () => props.color, motion], render);
useMutationObserver(document.documentElement, render, { attributeFilter: ['class'] });
function dispose() {
  generation++;
  disposeChart(chart, target.value);
  chart = undefined;
}
onBeforeUnmount(dispose);
</script>

<template>
  <div
    class="spark"
    role="img"
    :aria-label="`本周逐日趋势 ${values.join('、')}`"
    :title="`本周逐日趋势 ${values.join(' → ')}`"
  >
    <div ref="target" class="plot" />
  </div>
</template>

<style scoped>
.plot {
  width: 100%;
  height: 100%;
}
.spark {
  position: absolute;
  right: 9%;
  bottom: 2px;
  width: 34%;
  height: 40px;
  overflow: hidden;
  pointer-events: auto;
}
</style>
