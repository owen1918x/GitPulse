let probe: HTMLSpanElement | undefined;
let pixel: CanvasRenderingContext2D | null | undefined;

// G2 paints on canvas and parses colors with d3-color, which understands neither var()/light-dark()
// nor the oklab()/color() strings the browser computes for color-mix tokens. Normalize to rgba().
export function resolveColor(name: string, alpha?: number) {
  if (import.meta.env.DEV && !getComputedStyle(document.documentElement).getPropertyValue(name).trim())
    console.warn(`未定义的颜色变量 ${name}`);
  if (!probe) {
    probe = document.createElement('span');
    probe.style.display = 'none';
  }
  if (!probe.isConnected)
    document.body.append(probe);
  probe.style.color = `var(${name})`;
  const computed = getComputedStyle(probe).color;
  pixel ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!pixel)
    return computed;
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = computed;
  pixel.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${alpha ?? +(a / 255).toFixed(3)})`;
}
