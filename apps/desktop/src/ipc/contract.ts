export const desktopChannel = 'gitpulse:desktop';
export type WindowCommand = 'minimize' | 'toggleMaximize' | 'close';

export interface AppInfo {
  version: string
  platform: string
}

export interface DesktopBridge {
  getAppInfo: () => Promise<AppInfo>
  windowCommand: (command: WindowCommand) => Promise<void>
}

// Only expose the returned methods through contextBridge, never the transport.
export function createDesktopBridge(
  invoke: (
    channel: typeof desktopChannel,
    request: WindowCommand | 'getAppInfo',
  ) => Promise<unknown>,
): DesktopBridge {
  return {
    async getAppInfo() {
      const result = await invoke(desktopChannel, 'getAppInfo');
      if (
        !result
        || typeof result !== 'object'
        || !('version' in result)
        || typeof result.version !== 'string'
        || !('platform' in result)
        || typeof result.platform !== 'string'
      ) {
        throw new Error('桌面应用信息无效');
      }
      return { version: result.version, platform: result.platform };
    },
    async windowCommand(command) {
      await invoke(desktopChannel, command);
    },
  };
}

export interface Preferences {
  shortcut: string
  quitOnClose: boolean
}
export type Destination = 'main' | 'quick' | 'tray' | 'reports' | 'tasks' | 'daily';

export interface HealthEntry {
  time: number
  source: 'service' | 'renderer' | 'gpu'
  event: 'crash' | 'unresponsive' | 'recovered'
}

export const systemChannel = 'gitpulse:system';
export interface HealthReport {
  entries: HealthEntry[]
  signedUpdates: boolean
  autoInstall: boolean
  updateTime?: number
  lastUpdate?: 'installed' | 'rolled-back' | 'failed'
}
export type UpdateAction = 'check' | 'install' | 'download' | 'releases';
export type UpdateResult = string | null;
export const progressChannel = 'gitpulse:update-progress';
export interface UpdateProgress {
  phase: 'downloading' | 'verifying' | 'preparing'
  received: number
  total?: number
}
export interface SystemBridge {
  health: () => Promise<HealthReport>
  update: (action: UpdateAction, task?: string) => Promise<UpdateResult>
  updateNotes: () => Promise<string>
  onUpdateProgress: (task: string, listener: (value: UpdateProgress) => void) => () => void
}
