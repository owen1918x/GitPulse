<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core';
import { ref, watch } from 'vue';
import { resolveColor } from '@/components/charts/resolveColor';
import { useChart } from '@/components/charts/useChart';

const props = defineProps<{
  data: { key: string, end?: string, label?: string, value: number, series?: string, color?: string, projectId?: string }[]
  type: 'line' | 'bar' | 'ring' | 'pair' | 'multi'
  prior?: { key: string, date: string, end?: string, label?: string, value: number }[]
  priorLabel?: string
  height?: number
}>();
const emit = defineEmits<{ select: [string, end?: string], projectDate: [date: string, projectId: string, end?: string] }>();
const host = ref<HTMLDivElement>();
const reduced = usePreferredReducedMotion();
let first = true;
const { draw } = useChart(host, (Chart, container) => {
  const chart = new Chart({ container, autoFit: false, width: container.clientWidth, height: props.height || 222 });
  const data = props.data;
  if (!first || reduced.value === 'reduce')
    chart.animate(false);
  else chart.animate({ enter: { duration: 340 } });

  first = false;
  const ink = resolveColor('--muted');
  const keys = [...new Set(data.map(item => item.key))];
  const years = keys[0]?.slice(0, 4) !== keys.at(-1)?.slice(0, 4);
  const budget = Math.max(2, Math.floor((container.clientWidth - 55) / (years ? 104 : 68)));
  const labels = new Set(keys.length <= budget ? keys : Array.from({ length: budget }, (_, i) => keys[Math.round(i * (keys.length - 1) / (budget - 1))]));
  const tooltip = {
    title: (d: typeof data[number]) => d.label ?? d.key,
    items: [(d: typeof data[number]) => ({ name: d.series ?? '变更行数', value: `${(props.type === 'pair' && d.value > 0 ? '+' : '') + d.value.toLocaleString()} 行` })],
  };
  chart.interaction('tooltip', {
    shared: props.type !== 'ring',
    css: { '.g2-tooltip': { 'background': 'var(--raised)', 'color': 'var(--ink)', 'padding': '0', 'border-radius': 'var(--radius-xl)', 'box-shadow': 'var(--floating-shadow)' } },
    render: (_: unknown, options: { title: string, items: { name?: string, value?: unknown }[] }) => {
      const root = document.createElement('div');
      root.style.cssText = 'padding:10px 12px;max-width:min(300px,90vw);max-height:45vh;overflow-y:auto;overflow-wrap:anywhere;font-size:12px;font-variant-numeric:tabular-nums;color:var(--ink);border-radius:var(--radius-xl)';
      root.textContent = options.title;
      const seen = new Set<string>();
      for (const item of options.items) {
        const text = !item.name || item.name === 'value' ? '变更行数' : item.name;
        if (seen.has(text))
          continue;
        seen.add(text);
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:15px;justify-content:space-between;margin-top:4px';
        row.textContent = text;
        const value = document.createElement('b');
        value.style.color = text === '新增行数' ? 'var(--green)' : text === '删除行数' ? 'var(--red)' : 'var(--ink)';
        value.style.textAlign = 'right';
        value.textContent = item.value == null ? '未知' : String(item.value);
        row.append(value);
        root.append(row);
      }
      if (props.type === 'pair' && seen.has('新增行数') && seen.has('删除行数')) {
        const entries = data.filter(d => (d.label ?? d.key) === options.title);
        if (entries.length === 2) {
          const net = entries.reduce((total, d) => total + d.value, 0);
          const line = document.createElement('div');
          line.style.cssText = 'margin-top:6px;padding-top:5px;border-top:var(--hairline) solid var(--color-border);display:flex;justify-content:space-between;gap:15px';
          line.textContent = '净增行数';
          const count = document.createElement('b');
          count.textContent = `${(net > 0 ? '+' : '') + net.toLocaleString()} 行`;
          line.append(count);
          root.append(line);
        }
      }
      if (props.type !== 'ring') {
        const hint = document.createElement('div');
        hint.style.cssText = 'margin-top:6px;color:var(--sub);font-size:11px';
        hint.textContent = props.type === 'line' || props.type === 'multi' ? '点击数据点查看提交' : '点击查看提交';
        root.append(hint);
      }
      return root;
    },
  });
  const axis = {
    x: {
      title: false,
      labelFill: ink,
      labelFormatter: (d: string) =>
        !labels.has(d) ? '' : !years && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(5).replace('-', '/') : d,
      labelAutoRotate: false,
      labelAutoHide: false,
    },
    y: { title: false, tick: false, labelFill: ink, gridStroke: resolveColor('--color-border'), gridLineDash: [3, 4] },
  };
  const colors = [
    resolveColor('--data-color-series-1'),
    resolveColor('--data-color-series-2'),
    resolveColor('--data-color-series-3'),
    resolveColor('--data-color-series-4'),
    resolveColor('--data-color-series-5'),
    resolveColor('--blue-200'),
  ];
  if (props.prior?.length && (props.type === 'bar' || props.type === 'line')) {
    const mark = props.prior.length === 1 ? chart.point() : chart.line();
    mark.data(props.prior)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('stroke', resolveColor('--weak'))
      .style('lineDash', props.prior.length === 1 ? [] : [4, 4])
      .style('lineWidth', 1.5)
      .style('zIndex', 2)
      .tooltip({ title: 'key', items: [(d: { label?: string, value: number }) => ({ name: `${props.priorLabel || '上一周期'} ${d.label ?? ''}`, value: `${d.value.toLocaleString()} 行` })] });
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
      .tooltip(tooltip)
      .legend(false);
  }
  else if (props.type === 'multi') {
    chart.axis(axis);
    chart.legend('color', { itemLabelFill: ink });
    for (const mark of [chart.line(), chart.point()]) {
      mark
        .data(data)
        .encode('x', 'key')
        .encode('y', 'value')
        .encode('color', 'series')
        .tooltip(tooltip)
        .scale('color', { range: colors });
    }
  }
  else if (props.type === 'line') {
    chart.axis(axis);
    chart
      .area()
      .tooltip(false)
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('fill', `l(90) 0:${resolveColor('--data-color-series-1', 0.22)} 1:${resolveColor('--data-color-series-1', 0.01)}`);
    chart
      .line()
      .tooltip(tooltip)
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('stroke', colors[0])
      .style('lineWidth', 2);
    chart
      .point()
      .tooltip(tooltip)
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('fill', resolveColor('--paper'))
      .style('stroke', colors[0])
      .style('lineWidth', 2);
  }
  else {
    chart.axis(axis);
    const bar = chart
      .interval()
      .tooltip(tooltip)
      .data(data)
      .encode('x', 'key')
      .encode('y', 'value')
      .style('maxWidth', 45)
      .style('radiusTopLeft', 4)
      .style('radiusTopRight', 4);
    if (props.type === 'pair') {
      chart.legend('color', { itemLabelFill: ink });
      bar.encode('color', 'series').scale('color', { range: [resolveColor('--green'), resolveColor('--red')] });
    }
    else {
      bar.style('fill', colors[0]);
    }
  }
  chart.on('element:click', (e: { data: { data: { key: string, date?: string, end?: string, projectId?: string } } }) => {
    const { key, date, projectId, end } = e.data.data;
    if (projectId)
      emit('projectDate', key, projectId, end);
    else if (key)
      emit('select', date ?? key, end);
  });
  return chart;
});
watch(() => [props.data, props.type, props.prior, props.priorLabel, reduced.value], draw, { flush: 'post' });
</script>

<template>
  <div ref="host" :style="{ height: `${height || 222}px`, minWidth: '0', overflow: 'hidden' }" />
</template>
