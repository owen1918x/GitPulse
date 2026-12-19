export const desktopChannel = 'gitpulse:desktop';
export const themeChannel = 'gitpulse:theme';
export type WindowCommand = 'minimize' | 'toggleMaximize' | 'close';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface WindowThemePayload {
  mode: ThemeMode
  opaque?: boolean
  zoom?: number
}

export function parseThemePayload(value: unknown): Required<WindowThemePayload> {
  if (
    !value
    || typeof value !== 'object'
    || Object.keys(value).some(key => key !== 'mode' && key !== 'opaque' && key !== 'zoom')
    || !('mode' in value)
    || (value.mode !== 'system' && value.mode !== 'light' && value.mode !== 'dark')
    || ('opaque' in value && typeof value.opaque !== 'boolean')
    || ('zoom' in value && (typeof value.zoom !== 'number' || !(value.zoom >= 0.5 && value.zoom <= 2.5)))
  ) {
    throw new Error('无效主题参数');
  }
  return {
    mode: value.mode,
    opaque: 'opaque' in value && value.opaque === true,
    zoom: 'zoom' in value && typeof value.zoom === 'number' ? value.zoom : 1,
  };
}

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
