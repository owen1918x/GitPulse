import type { UpdateAction, UpdateProgress } from './desktop';
import { useStorage } from '@vueuse/core';
import { computed, ref } from 'vue';
import { toast } from 'vue-sonner';
import { desktop } from './desktop';

export const availableVersion = ref('');
export const active = ref<UpdateAction>();
export const failure = ref('');
export const progress = ref<UpdateProgress>();
export const autoCheck = useStorage('gitpulse-check-updates', false);
const lastCheck = useStorage('gitpulse-last-check', 0);
const reminder = useStorage('gitpulse-update-reminder', { version: '', due: 0 });
const hour = 3600000;
export const deferred = computed(() => !!availableVersion.value && reminder.value.version === availableVersion.value);
let timer: number | undefined;
let showSettings: () => void;
export const focusUpdates = ref(false);
let notice: string | number | undefined;

export function clearReminder() {
  window.clearTimeout(timer);
  reminder.value = { version: '', due: 0 };
  if (notice !== undefined)
    toast.dismiss(notice);
  notice = undefined;
}
export function remindLater() {
  clearReminder();
  reminder.value = { version: availableVersion.value, due: Date.now() + hour };
  schedule();
}

function announce() {
  notice = toast.info(`GitPulse ${availableVersion.value} 可用`, {
    duration: 15000,
    action: { label: '查看更新', onClick: () => showSettings() },
    cancel: { label: '稍后提醒', onClick: remindLater },
  });
}

async function check() {
  if (!desktop?.update)
    return;
  active.value = 'check';
  availableVersion.value = '';
  failure.value = '';
  try {
    availableVersion.value = (await desktop.update('check')) || '';
    if (reminder.value.version !== availableVersion.value)
      clearReminder();
  }
  finally {
    active.value = undefined;
  }
}

function schedule() {
  window.clearTimeout(timer);
  const remaining = reminder.value.due - Date.now();
  timer = window.setTimeout(async () => {
    if (active.value) {
      timer = window.setTimeout(schedule, 5000);
      return;
    }
    await deliverReminder();
  }, Math.max(0, Math.min(remaining, hour)));
}

async function deliverReminder() {
  if (active.value)
    return;
  clearReminder();
  try {
    if (!availableVersion.value)
      await check();
    if (availableVersion.value)
      announce();
    else
      toast.success('当前已是最新版本');
  }
  catch {
    toast.warning('更新提醒 · 暂时无法检查版本', { action: { label: '重试', onClick: () => void deliverReminder() } });
  }
}

export async function checkOnStart(open: () => void) {
  showSettings = open;
  if (!desktop?.health || !desktop.update)
    return;
  try {
    const report = await desktop.health();
    if (!report.signedUpdates)
      return;
    if (reminder.value.version && Number.isFinite(reminder.value.due)) {
      schedule();
      return;
    }
    const now = Date.now();
    if (!autoCheck.value || active.value || (now >= lastCheck.value && now - lastCheck.value < 24 * hour))
      return;
    lastCheck.value = now;
    await check();
    if (availableVersion.value)
      announce();
  }
  catch {
    // Startup remains usable offline. Manual checks display the failure.
  }
}

export async function update(action: UpdateAction) {
  if (active.value || !desktop?.update)
    return;
  let task: string | undefined;
  let off: (() => void) | undefined;
  try {
    if (action === 'check') {
      await check();
      if (!availableVersion.value)
        toast.success('当前已是最新版本');
      return;
    }
    active.value = action;
    if (action !== 'releases') {
      failure.value = '';
      progress.value = { phase: 'downloading', received: 0 };
      task = crypto.randomUUID();
      off = desktop.onUpdateProgress?.(task, value => (progress.value = value));
    }
    await desktop.update(action, task);
    if (action === 'install')
      clearReminder();
    if (action === 'download')
      toast.success('已校验安装包。请保存工作并退出应用后安装。');
  }
  catch (e) {
    failure.value = e instanceof Error ? e.message.replace(/^Error invoking remote method .*?: Error: /, '') : '更新操作失败';
  }
  finally {
    off?.();
    progress.value = undefined;
    active.value = undefined;
  }
}
