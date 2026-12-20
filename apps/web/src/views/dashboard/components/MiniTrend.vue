<script setup lang="ts">
import { usePreferredReducedMotion, useResizeObserver } from '@vueuse/core';
import { ref, watch } from 'vue';
import { resolveColor } from '@/components/charts/resolveColor';
import { useChart } from '@/components/charts/useChart';

const props = defineProps<{ values: number[], color: string }>();
const target = ref<HTMLDivElement>();
const motion = usePreferredReducedMotion();
let first = true;
let visible = false;
const { draw, dispose } = useChart(target, (Chart, container) => {
  const color = resolveColor(props.color);
  const chart = new Chart({ container, autoFit: false, width: container.clientWidth, height: container.clientHeight, inset: 0, margin: 0, padding: 2 });
  chart.axis(false).legend(false).interaction('tooltip', false);
  if (!first || motion.value === 'reduce')
    chart.animate(false);
  else chart.animate({ enter: { duration: 320 } });
  first = false;
  chart.data(props.values.map((value, index) => ({ index, value })));
  chart.scale('y', { domain: [0, Math.max(1, ...props.values)] });
  chart
    .line()
    .encode('x', 'index')
    .encode('y', 'value')
    .style('stroke', color)
    .style('lineWidth', 1.6);
  return chart;
}, () => visible);
// The metrics container hides sparklines on narrow layouts. useChart redraws after the width settles.
useResizeObserver(target, ([entry]) => {
  const { width, height } = entry.contentRect;
  const next = width > 0 && height > 0;
  if (visible === next)
    return;
  visible = next;
  if (visible) {
    void draw();
    return;
  }
  dispose();
});
watch([() => props.values.join(','), () => props.color, motion], draw);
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
