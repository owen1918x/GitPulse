import type { Chart as G2Chart } from '@antv/g2';
import type { Ref } from 'vue';
import { useMutationObserver } from '@vueuse/core';
import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import { disposeChart } from './disposeChart';

export function useChart(
  host: Ref<HTMLDivElement | undefined>,
  create: (Constructor: typeof G2Chart, container: HTMLDivElement) => G2Chart,
  visible = () => true,
) {
  let chart: G2Chart | undefined;
  let generation = 0;
  let paused = false;

  function dispose() {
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
    chart = create(Chart, host.value);
    await chart.render();
  }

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
