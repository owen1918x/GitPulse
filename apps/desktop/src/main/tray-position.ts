import type { Point, Rectangle } from 'electron';

// Electron reports taskbar and window geometry in device-independent pixels.
export function trayPosition(area: Rectangle, icon: Rectangle, cursor: Point, width: number, height: number) {
  const center = { x: icon.x + icon.width / 2, y: icon.y + icon.height / 2 };
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  // The overflow menu can return a missing rectangle or the bounds on a different display.
  const valid = icon.width > 0 && icon.height > 0
    && center.x >= area.x - 96 && center.x <= right + 96
    && center.y >= area.y - 96 && center.y <= bottom + 96;
  const anchor = valid ? center : cursor;
  const insetX = Math.min(10, Math.max(0, Math.floor((area.width - width) / 2)));
  const insetY = Math.min(10, Math.max(0, Math.floor((area.height - height) / 2)));
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(Math.round(v), max));
  const side = anchor.x < area.x || anchor.x >= right;
  const x = clamp(anchor.x - width / 2, area.x + insetX, right - width - insetX);
  const y = side
    ? clamp(anchor.y - height / 2, area.y + insetY, bottom - height - insetY)
    : clamp(anchor.y < area.y + area.height / 2 ? area.y : bottom, area.y + insetY, bottom - height - insetY);
  return { x, y };
}
