import type { Point, Rectangle } from 'electron';
import { app, Menu, Tray } from 'electron';
import { pulse } from './icon';
import { desktop, reportError } from './platform';

interface TrayActions {
  open: (path?: '/' | '/reports' | '/tasks') => Promise<void>
  panel: (bounds: Rectangle, position: Point) => Promise<void>
  synchronize: () => Promise<void>
  generate: () => Promise<unknown>
}
export function createTray(actions: TrayActions) {
  const tray = new Tray(pulse());
  tray.setToolTip('GitPulse · Git 工作洞察');
  const home = () => {
    void actions.open().catch(reportError);
  };
  function menu() {
    return Menu.buildFromTemplate([
      { label: '打开工作台', click: home },
      { type: 'separator' },
      {
        label: '立即同步',
        click: () => {
          void actions.synchronize().catch(reportError);
        },
      },
      {
        label: '生成今日日报',
        click: () => {
          void actions
            .generate()
            .then(() => actions.open('/reports'))
            .catch(reportError);
        },
      },
      {
        label: '查看任务状态',
        click: () => {
          void actions.open('/tasks').catch(reportError);
        },
      },
      { type: 'separator' },
      {
        label: app.isPackaged ? '开机自启动' : '开机自启动（开发模式不可用）',
        enabled: app.isPackaged,
        type: 'checkbox',
        checked: desktop.isEnabled(),
        click: (item) => {
          try {
            desktop.startup(item.checked);
          }
          catch (error) {
            reportError(error);
          }
        },
      },
      { label: '退出 GitPulse', click: () => app.quit() },
    ]);
  }
  // Re-read login settings after the web preferences have changed.
  const popup = () => tray.popUpContextMenu(menu());
  tray.on('right-click', popup);
  tray.on('click', (_, bounds, position) => {
    void actions.panel(bounds, position).catch(reportError);
  });
  return { tray, menu, home };
}
