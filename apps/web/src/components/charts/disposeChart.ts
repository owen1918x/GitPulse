import type { Chart } from '@antv/g2';

// G2 detaches its canvas on destroy. Release its backing store immediately as well,
// without waiting for Chromium to collect the detached element after navigation.
export function disposeChart(chart: Chart | undefined, container: HTMLElement | undefined) {
  if (!chart)
    return;
  const canvases = container?.querySelectorAll('canvas');
  chart.destroy();
  canvases?.forEach((canvas) => {
    canvas.width = 0;
    canvas.height = 0;
  });
}
