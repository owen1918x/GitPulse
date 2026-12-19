import type { IpcMainInvokeEvent, Point, Rectangle, Session, Tray } from 'electron';
import type { Destination, HealthReport } from '../ipc/contract';
import { join } from 'node:path';
import process from 'node:process';
import { app, BrowserWindow, globalShortcut, ipcMain, screen } from 'electron';
import { desktopChannel, progressChannel, systemChannel } from '../ipc/contract';
import { createDesktopHandler } from '../ipc/handler';
import { lastUpdate } from './handoff';
import { history } from './health';
import { pulse } from './icon';
import { placement } from './placement';
import { reportError } from './platform';
import { preferences } from './preferences';
import { origin } from './protocol';
import { trayPosition } from './tray-position';
import { signedUpdates, updateManager } from './updates';

type Role = 'quick' | 'tray' | 'main';
const paths = [
  '/',
  '/projects',
  '/notes',
  '/analytics',
  '/people',
  '/reports',
  '/settings',
  '/tasks',
  '/ai',
];
const destinations: Destination[] = ['quick', 'main', 'reports', 'tasks', 'tray', 'daily'];
export function createWindows(session: Session, testing: boolean, getTray: () => Tray, prepareUpdate: () => Promise<boolean>) {
  const layout = placement();
  const windows = new Map<Role, BrowserWindow>();
  const loading = new Map<Role, Promise<void>>();
  const prefs = preferences(testing, () => {
    void open('quick').catch(reportError);
  });
  const profile = { version: app.getVersion(), platform: process.platform };
  let lastBlur = 0;
  function create(role: Role) {
    const main = role === 'main';
    const quick = role === 'quick';
    const win = new BrowserWindow({
      show: false,
      width: main ? 1440 : quick ? 650 : 360,
      height: main ? 900 : quick ? 320 : 430,
      ...(main ? layout.options : {}),
      frame: main && process.platform === 'darwin',
      ...(main && process.platform === 'darwin'
        ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 17 } }
        : {}),
      transparent: !main,
      resizable: main,
      minimizable: main,
      maximizable: main,
      skipTaskbar: !main,
      alwaysOnTop: !main,
      fullscreenable: main,
      title: 'GitPulse',
      icon: pulse(),
      webPreferences: {
        session,
        preload: join(app.getAppPath(), 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        additionalArguments: main ? ['--gitpulse-main'] : [],
      },
    });
    windows.set(role, win);
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    // A dead renderer must not be cached as a reusable, blank application window.
    win.webContents.on('render-process-gone', () => {
      if (!win.isDestroyed())
        win.destroy();
    });
    win.on('close', (event) => {
      event.preventDefault();
      if (main && prefs.get().quitOnClose)
        app.quit();
      else win.hide();
    });
    win.on('closed', () => {
      windows.delete(role);
      loading.delete(role);
    });
    if (role === 'tray') {
      win.on('blur', () => {
        lastBlur = Date.now();
        win.hide();
      });
    }
    const url = `${origin}/${main ? '' : `?panel=${role}`}`;
    const painted = role === 'tray'
      ? new Promise<void>((resolve) => {
          win.once('ready-to-show', resolve);
          win.once('closed', resolve);
        })
      : Promise.resolve();
    loading.set(
      role,
      Promise.all([win.loadURL(url), painted]).then(() => {}).catch((error) => {
        win.destroy();
        throw error;
      }),
    );
    return win;
  }
  let opening = false;
  async function toggleTray(bounds: Rectangle, position: Point) {
    const tray = windows.get('tray');
    if (opening || Date.now() - lastBlur < 200)
      return;
    if (tray?.isVisible()) {
      tray.hide();
      return;
    }
    opening = true;
    try {
      await open('tray', true, { bounds, position });
    }
    finally {
      opening = false;
    }
  }
  async function open(target: Destination, show = true, click?: { bounds: Rectangle, position: Point }) {
    const role = target === 'quick' || target === 'tray' ? target : 'main';
    const win = windows.get(role) ?? create(role);
    await loading.get(role);
    if (win.isDestroyed())
      throw new Error('窗口已关闭');
    if (show && !testing) {
      if (role === 'main' && layout.maximized) {
        win.maximize();
        layout.maximized = false;
      }
      if (role === 'tray') {
        // Use the original event, before the taskbar overflow closes or the pointer moves.
        const icon = click?.bounds?.width ? click.bounds : getTray().getBounds();
        const cursor = click?.position ?? screen.getCursorScreenPoint();
        const display = icon.width && icon.height ? screen.getDisplayMatching(icon) : screen.getDisplayNearestPoint(cursor);
        const [w, h] = win.getSize();
        const position = trayPosition(display.workArea, icon, cursor, w, h);
        win.setPosition(position.x, position.y);
      }
      if (role === 'quick') {
        const { x, y, width, height } = screen.getDisplayNearestPoint(
          screen.getCursorScreenPoint(),
        ).workArea;
        const [w, h] = win.getSize();
        win.setPosition(x + Math.round((width - w) / 2), y + Math.round((height - h) * 0.36));
      }
      if (win.isMinimized())
        win.restore();
      win.show();
      win.focus();
    }
    if (target === 'daily')
      win.webContents.send('gitpulse:navigate', '/reports?daily=1');
    else if (target === 'reports' || target === 'tasks')
      win.webContents.send('gitpulse:navigate', `/${target}`);
    return win;
  }
  function trusted(event: IpcMainInvokeEvent, args: unknown[]) {
    const entry = [...windows].find(
      ([, win]) => !win.isDestroyed() && win.webContents === event.sender,
    );
    const frame = event.senderFrame;
    if (!entry || !frame || frame !== event.sender.mainFrame || args.length !== 1)
      throw new Error('拒绝非受信请求');
    const [role, win] = entry;
    const url = new URL(frame.url);
    if (
      url.protocol !== 'gitpulse:'
      || url.host !== 'client'
      || url.username
      || url.password
      || !paths.includes(url.pathname)
      || (role === 'main' && url.searchParams.has('panel'))
      || (role !== 'main' && (url.pathname !== '/' || url.searchParams.get('panel') !== role))
    ) {
      throw new Error('无效页面');
    }
    return { role, win };
  }
  ipcMain.handle(desktopChannel, (event, ...args) => {
    const { role, win } = trusted(event, args);
    if (args[0] === 'getAppInfo')
      return { ...profile, ...prefs.get() };
    if (role !== 'main' && args[0] !== 'close')
      throw new Error('当前窗口无权执行该操作');
    return createDesktopHandler(win, event.sender.mainFrame.url, profile)(event, ...args);
  });
  const updates = updateManager(prepareUpdate);
  ipcMain.handle(systemChannel, (event, ...args) => {
    if (trusted(event, args).role !== 'main')
      throw new Error('仅主窗口可访问');
    const action = args[0];
    if (action && typeof action === 'object' && 'task' in action && 'action' in action) {
      const task = action.task;
      if (typeof task !== 'string' || !/^[a-f0-9-]{36}$/.test(task) || (action.action !== 'install' && action.action !== 'download'))
        throw new Error('无效更新任务');
      const sender = event.sender;
      return updates.run(action.action, (progress) => {
        if (!sender.isDestroyed())
          sender.send(progressChannel, task, progress);
      });
    }
    if (action === 'updateNotes')
      return updates.notes();
    if (action === 'health')
      return { entries: history(), signedUpdates, autoInstall: updates.autoInstall(), ...lastUpdate() } satisfies HealthReport;
    if (action === 'check' || action === 'download' || action === 'install' || action === 'releases')
      return updates.run(action);
    throw new Error('未知操作');
  });
  ipcMain.handle('gitpulse:configure', (event, ...args) => {
    if (trusted(event, args).role !== 'main')
      throw new Error('仅可在主窗口修改设置');
    prefs.configure(args[0]);
  });
  ipcMain.handle('gitpulse:open', async (event, ...args) => {
    const { role, win } = trusted(event, args);
    const dest = args[0] as Destination;
    if (!destinations.includes(dest) || (role === 'quick' && dest !== 'main'))
      throw new Error('无效窗口');
    if (role === 'tray')
      win.hide();
    await open(dest);
  });
  function dispose() {
    const main = windows.get('main');
    if (main && !main.isDestroyed())
      layout.save(main);
    if (!testing)
      globalShortcut.unregisterAll();
    for (const channel of [
      desktopChannel,
      systemChannel,
      'gitpulse:configure',
      'gitpulse:open',
    ])
      ipcMain.removeHandler(channel);
    for (const win of windows.values()) win.destroy();
  }
  return { open, dispose, toggleTray };
}
