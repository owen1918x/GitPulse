<script setup lang="ts">
import type { Chart } from '@antv/g2';
import { useMutationObserver, usePreferredReducedMotion } from '@vueuse/core';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { disposeChart } from '@/components/charts/disposeChart';

const props = defineProps<{
  data: { key: string, value: number, series?: string, color?: string }[]
  type: 'line' | 'bar' | 'ring' | 'pair' | 'multi'
  prior?: { key: string, value: number }[]
  height?: number
}>();
const emit = defineEmits<{ select: [string] }>();
const host = ref<HTMLDivElement>();
const reduced = usePreferredReducedMotion();
useMutationObserver(document.documentElement, () => draw(), { attributeFilter: ['class'] });
let chart: Chart | undefined;
let version = 0;
async function draw() {
  const v = ++version;
  const { Chart } = await import('@antv/g2');
  if (!host.value || v !== version)
    return;
  disposeChart(chart, host.value);
  chart = new Chart({ container: host.value, autoFit: true, height: props.height || 222 });
  const data = props.data;
  if (reduced.value === 'reduce')
    chart.animate(false);
  else chart.animate({ enter: { duration: 340 } });

  const ink = getComputedStyle(document.documentElement).getPropertyValue('--muted');
  const axis = {
    x: {
      title: false,
      labelFill: ink,
      labelFormatter: (d: string) =>
        /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(5).replace('-', '/') : d,
      labelAutoRotate: false,
      labelAutoHide: true,
    },
    y: { title: false, labelFill: ink, gridLineDash: [3, 4] },
  };
  const colors = [
    getComputedStyle(document.documentElement).getPropertyValue('--blue').trim(),
    '#6689da',
    '#eab45c',
    '#a08ada',
    '#e18478',
    '#47aec0',
  ];
  if (props.prior?.length && (props.type === 'bar' || props.type === 'line')) {
    chart
      .line()
      .data(props.prior)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('stroke', '#9fadc5')
      .style('lineDash', [4, 4])
      .style('lineWidth', 1.5)
      .tooltip({ items: [{ field: 'value', name: '上一周期' }] });
  }
  if (props.type === 'ring') {
    chart.coordinate({ type: 'theta', innerRadius: 0.73, outerRadius: 0.96 });
    chart
      .interval()
      .data(data)
      .transform({ type: 'stackY' })
      .encode('y', 'value')
      .encode('color', 'key')
      .scale('color', {
        domain: data.map(item => item.key),
        range: data.map((item, i) => item.color || colors[i % colors.length]),
      })
      .style('inset', 1.5)
      .style('radius', 4)
      .legend(false);
  }
  else if (props.type === 'multi') {
    chart.axis(axis);
    for (const mark of [chart.line(), chart.point()]) {
      mark
        .data(data)
        .encode('x', 'key')
        .encode('y', 'value')
        .encode('color', 'series')
        .scale('color', { range: colors });
    }
  }
  else if (props.type === 'line') {
    chart.axis(axis);
    chart
      .area()
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('fill', 'l(90) 0:rgba(75,96,219,0.24) 1:rgba(75,96,219,0.01)');
    chart
      .line()
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('stroke', colors[0])
      .style('lineWidth', 2);
    chart
      .point()
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('fill', '#fff')
      .style('stroke', colors[0])
      .style('lineWidth', 2);
  }
  else {
    chart.axis(axis);
    const bar = chart
      .interval()
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('maxWidth', 45)
      .style('radiusTopLeft', 4)
      .style('radiusTopRight', 4);
    if (props.type === 'pair')
      bar.encode('color', 'series').scale('color', { range: ['#138456', colors[4]] });
    else bar.style('fill', colors[0]);
  }
  chart.on('element:click', (e: { data: { data: { key: string } } }) =>
    emit('select', e.data.data.key));
  await chart.render();
}
onMounted(draw);
watch(() => [props.data, props.type, props.prior, reduced.value], draw, { flush: 'post' });
onBeforeUnmount(() => {
  version++;
  disposeChart(chart, host.value);
});
</script>

<template>
  <div ref="host" :style="{ height: `${height || 222}px`, minWidth: '0', overflow: 'hidden' }" />
</template>
