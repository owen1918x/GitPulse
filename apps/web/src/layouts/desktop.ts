import type {
  AppInfo,
  Destination,
  Preferences,
  SystemBridge,
  WindowCommand,
  WindowThemePayload,
} from '../../../desktop/src/ipc/contract';
import { useStorage } from '@vueuse/core';
import { ref } from 'vue';

export type { HealthReport, ThemeMode, UpdateAction, UpdateProgress, WindowThemePayload } from '../../../desktop/src/ipc/contract';

interface DesktopApi extends Partial<SystemBridge> {
  windowCommand: (command: WindowCommand) => Promise<void>
  open: (target: Destination) => Promise<void>
  getAppInfo: () => Promise<AppInfo & Preferences>
  configure?: (settings: Preferences) => Promise<void>
  setTheme?: (payload: WindowThemePayload) => Promise<void>
  onNavigate?: (callback: (path: string) => void) => () => void
}
declare global {
  interface Window {
    gitpulseDesktop?: DesktopApi
  }
}

export const desktop = window.gitpulseDesktop;
export const modKey = navigator.platform.includes('Mac') ? '⌘' : 'Ctrl';
const panel = new URLSearchParams(location.search).get('panel');
export const surface = panel === 'quick' || panel === 'tray' ? panel : 'main';
export const overlay = ref<'quick' | 'tray'>();
export const density = useStorage('gp-density', 'standard');
export const detailsHidden = useStorage('gp-details-hidden', false);
export const fileTreeHidden = useStorage('gp-file-tree-hidden', false);
export const sidebarCollapsed = useStorage('gp-sidebar-collapsed', false);
export const sidebarWidth = useStorage('gp-sidebar-width', 260);
sidebarWidth.value = Math.min(520, Math.max(240, Number(sidebarWidth.value) || 260));
export const opaqueWindow = useStorage('gp-opaque-window', false);
export const settingsOpen = ref(false);
/** Deep-link target from `/settings?tab=&rule=&project=`; the URL itself never stays on `/settings`. */
export const settingsLink = ref<{ tab?: string, rule?: string, project?: string, seq: number }>({ seq: 0 });

export function openSettings(link: { tab?: string, rule?: string, project?: string } = {}) {
  settingsLink.value = { ...link, seq: settingsLink.value.seq + 1 };
  settingsOpen.value = true;
}

/** `/settings` only opens the dialog over the current page, so leave guards must let it through. */
export function isSettingsLink(to: { path: string }) {
  return to.path === '/settings';
}

export function modalOpen() {
  return !!document.querySelector(':is(.overlay,[data-slot=dialog-content],[data-slot=alert-dialog-content]):not([data-state=closed])');
}
export const desktopInfo = ref<AppInfo & Preferences>();

export async function openQuick() {
  if (desktop)
    await desktop.open('quick');
  else overlay.value = 'quick';
}

export function closePanel() {
  if (desktop && surface !== 'main')
    return desktop.windowCommand('close');
  overlay.value = undefined;
}

export const events = new BroadcastChannel('gitpulse-workspace');
