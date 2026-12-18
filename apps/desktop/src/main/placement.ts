import type { BrowserWindow, Rectangle } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, screen } from 'electron';

export function placement() {
  const path = join(app.getPath('userData'), 'window.json');
  let rect: Rectangle | undefined;
  let maximized = false;
  try {
    const { x, y, width, height, full } = JSON.parse(readFileSync(path, 'utf8'));
    if (
      [x, y, width, height].every(Number.isSafeInteger)
      && Math.max(Math.abs(x), Math.abs(y), width, height) < 100000
      && width > 0
      && height > 0
    ) {
      rect = { x, y, width, height };
      maximized = full === true;
    }
  }
  catch {}
  const area = (rect ? screen.getDisplayMatching(rect) : screen.getPrimaryDisplay()).workArea;
  const minWidth = Math.min(960, area.width);
  const minHeight = Math.min(620, area.height);
  const width = Math.min(area.width, Math.max(minWidth, rect?.width ?? 1440));
  const height = Math.min(area.height, Math.max(minHeight, rect?.height ?? 900));
  const x = Math.max(
    area.x,
    Math.min(area.x + area.width - width, rect?.x ?? area.x + Math.round((area.width - width) / 2)),
  );
  const y = Math.max(
    area.y,
    Math.min(
      area.y + area.height - height,
      rect?.y ?? area.y + Math.round((area.height - height) / 2),
    ),
  );
  return {
    options: { x, y, minWidth, minHeight, width, height },
    maximized,
    save(win: BrowserWindow) {
      try {
        writeFileSync(path, JSON.stringify({ ...win.getNormalBounds(), full: win.isMaximized() }));
      }
      catch {}
    },
  };
}
