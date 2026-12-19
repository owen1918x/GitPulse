import type { Chart as G2Chart } from '@antv/g2';
import type { Ref } from 'vue';
import { useMutationObserver, useResizeObserver } from '@vueuse/core';
import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import { disposeChart } from './disposeChart';

export function useChart(
  host: Ref<HTMLDivElement | undefined>,
  create: (Constructor: typeof G2Chart, container: HTMLDivElement) => G2Chart,
  visible = () => true,
) {
  let chart: G2Chart | undefined;
  let width = 0;
  let resizeTimer: number | undefined;
  let generation = 0;
  let paused = false;

  function dispose() {
    window.clearTimeout(resizeTimer);
    generation++;
    disposeChart(chart, host.value);
    chart = undefined;
  }
  async function draw() {
    // A shared query can mount a chart in a cached, detached statistics page.
    if (!host.value)
      return;
    if (!host.value.isConnected)
      paused = true;
    if (paused || !visible())
      return;
    const id = ++generation;
    const { Chart } = await import('@antv/g2');
    if (id !== generation || !host.value?.isConnected)
      return;
    disposeChart(chart, host.value);
    width = host.value.clientWidth;
    chart = create(Chart, host.value);
    await chart.render();
  }

  // Axis tick density depends on the settled container width, not just canvas fitting.
  useResizeObserver(host, () => {
    window.clearTimeout(resizeTimer);
    if (paused || !host.value?.clientWidth || width === host.value.clientWidth)
      return;
    resizeTimer = window.setTimeout(() => {
      if (host.value?.clientWidth && width !== host.value.clientWidth)
        void draw();
    }, 85);
  });
  useMutationObserver(document.documentElement, draw, { attributeFilter: ['class'] });
  onMounted(draw);
  onBeforeUnmount(dispose);
  onDeactivated(() => {
    paused = true;
    dispose();
  });
  onActivated(() => {
    if (paused) {
      paused = false;
      void draw();
    }
  });
  return { draw, dispose };
}
