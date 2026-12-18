import type {
  AppInfo,
  Destination,
  Preferences,
  SystemBridge,
  WindowCommand,
} from '../../../desktop/src/ipc/contract';
import { useStorage } from '@vueuse/core';
import { ref } from 'vue';

export type { HealthReport, UpdateAction, UpdateProgress } from '../../../desktop/src/ipc/contract';
interface DesktopApi extends Partial<SystemBridge> {
  windowCommand: (command: WindowCommand) => Promise<void>
  open: (target: Destination) => Promise<void>
  getAppInfo: () => Promise<AppInfo & Preferences>
  configure?: (settings: Preferences) => Promise<void>
  onNavigate?: (callback: (path: string) => void) => () => void
}
declare global {
  interface Window {
    gitpulseDesktop?: DesktopApi
  }
}
export const desktop = window.gitpulseDesktop;
const panel = new URLSearchParams(location.search).get('panel');
export const surface = panel === 'quick' || panel === 'tray' ? panel : 'main';
export const overlay = ref<'quick' | 'tray'>();
export const density = useStorage('gp-density', 'standard');
export const detailsHidden = useStorage('gp-details-hidden', false);
export const sidebarWidth = useStorage('gp-sidebar-width', 216);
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
