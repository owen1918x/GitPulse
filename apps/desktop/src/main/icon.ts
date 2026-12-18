import { Buffer } from 'node:buffer';
import process from 'node:process';
import { nativeImage } from 'electron';

export function pulse() {
  const width = 32;
  const height = 32;
  const data = Buffer.alloc(width * height * 4);
  const points = [
    [4, 16],
    [10, 16],
    [14, 7],
    [18, 25],
    [22, 16],
    [28, 16],
  ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (
        Math.hypot(Math.max(0, Math.abs(x - 15.5) - 8), Math.max(0, Math.abs(y - 15.5) - 8)) > 7.5
      )
        continue;
      const white = points.slice(1).some(([u, v], i) => {
        const [a, b] = points[i];
        const dx = u - a;
        const dy = v - b;
        const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(x - a - dx * t, y - b - dy * t) < 1.6;
      });
      data.set(white ? [255, 255, 255, 255] : [218, 84, 84, 255], 4 * (x + y * width));
    }
  }
  const icon = nativeImage.createFromBitmap(data, { width, height });
  return process.platform === 'darwin' ? icon.resize({ width: 18, height: 18 }) : icon;
}
