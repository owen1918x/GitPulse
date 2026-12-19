import type { Destination, Preferences, SystemBridge, UpdateProgress, WindowThemePayload } from './ipc/contract';
import { contextBridge, ipcRenderer } from 'electron';
import { createDesktopBridge, progressChannel, systemChannel, themeChannel } from './ipc/contract';

const bridge = createDesktopBridge((channel, request) => ipcRenderer.invoke(channel, request));
// Sandboxed preloads receive Electron’s restricted global process, not node:process.
// eslint-disable-next-line node/prefer-global/process
const isMain = process.argv.includes('--gitpulse-main');
const system: SystemBridge = {
  health: () => ipcRenderer.invoke(systemChannel, 'health'),
  update: (action, task) => ipcRenderer.invoke(systemChannel, task ? { action, task } : action),
  updateNotes: () => ipcRenderer.invoke(systemChannel, 'updateNotes'),
  onUpdateProgress(task, callback) {
    const listener = (_event: unknown, id: string, progress: UpdateProgress) => {
      if (id === task)
        callback(progress);
    };
    ipcRenderer.on(progressChannel, listener);
    return () => {
      ipcRenderer.removeListener(progressChannel, listener);
    };
  },
};
contextBridge.exposeInMainWorld('gitpulseDesktop', {
  windowCommand: bridge.windowCommand,
  getAppInfo: () => ipcRenderer.invoke('gitpulse:desktop', 'getAppInfo'),
  open: (target: Destination) => ipcRenderer.invoke('gitpulse:open', target),
  ...(isMain
    ? {
        ...system,
        configure: (preferences: Preferences) =>
          ipcRenderer.invoke('gitpulse:configure', preferences),
        setTheme: (payload: WindowThemePayload) =>
          ipcRenderer.invoke(themeChannel, payload),
        onNavigate: (callback: (path: string) => void) => {
          const listener = (_event: unknown, path: string) => callback(path);
          ipcRenderer.on('gitpulse:navigate', listener);
          return () => ipcRenderer.removeListener('gitpulse:navigate', listener);
        },
      }
    : {}),
});
