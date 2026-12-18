import type { HealthEntry } from '../ipc/contract';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, Notification } from 'electron';

export function history(): HealthEntry[] {
  try {
    const data: unknown = JSON.parse(
      readFileSync(join(app.getPath('userData'), 'health.json'), 'utf8'),
    );
    if (!Array.isArray(data))
      return [];
    return data
      .slice(-40)
      .flatMap(({ time, source, event }) =>
        Number.isSafeInteger(time)
        && ['service', 'renderer', 'gpu'].includes(source)
        && ['crash', 'unresponsive', 'recovered'].includes(event)
          ? [{ time, source, event }]
          : [],
      );
  }
  catch {
    return [];
  }
}
export function recordHealth(source: HealthEntry['source'], event: HealthEntry['event']) {
  try {
    const file = join(app.getPath('userData'), 'health.json');
    const list = [...history(), { time: Date.now(), source, event }].slice(-40);
    writeFileSync(`${file}.tmp`, JSON.stringify(list));
    renameSync(`${file}.tmp`, file);
  }
  catch {
    /* Recording a failure must not interrupt recovery. */
  }
}
export function monitorService(
  jobs: { tasks: { size: number }, listeners: Set<() => void> },
  testing: boolean,
  open: () => Promise<unknown>,
) {
  if (testing)
    return;
  app.on('render-process-gone', (_, __, details) => {
    if (details.reason !== 'clean-exit')
      recordHealth('renderer', 'crash');
  });
  app.on('child-process-gone', (_, info) => {
    if (info.type === 'GPU' && info.reason !== 'clean-exit')
      recordHealth('gpu', 'crash');
  });
  app.on('browser-window-created', (_, win) => {
    let stalled = false;
    win.on('unresponsive', () => {
      stalled = true;
      recordHealth('renderer', 'unresponsive');
    });
    win.on('responsive', () => {
      if (stalled)
        recordHealth('renderer', 'recovered');
      stalled = false;
    });
  });
  let running = jobs.tasks.size > 0;
  const onChange = () => {
    const idle = running && jobs.tasks.size === 0;
    running = jobs.tasks.size > 0;
    if (!idle || BrowserWindow.getFocusedWindow() || !Notification.isSupported())
      return;
    const notice = new Notification({
      title: 'GitPulse',
      body: '后台任务已结束，点击查看执行结果。',
      silent: true,
    });
    notice.on('click', () => {
      void open().catch(() => {});
    });
    notice.show();
  };
  jobs.listeners.add(onChange);
  app.once('before-quit', () => jobs.listeners.delete(onChange));
}
