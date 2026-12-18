import { useStorage } from '@vueuse/core';
import { ref } from 'vue';
import { desktop } from './desktop';

export const availableVersion = ref('');
export const checking = ref(false);

export async function checkForUpdate() {
  if (checking.value || !desktop?.update)
    return;
  checking.value = true;
  availableVersion.value = '';
  try {
    availableVersion.value = (await desktop.update('check')) || '';
    return availableVersion.value;
  }
  finally {
    checking.value = false;
  }
}

export const autoCheck = useStorage('gitpulse-check-updates', false);
const lastCheck = useStorage('gitpulse-last-check', 0);
export async function checkOnStart(notify: (message: string) => void) {
  if (!autoCheck.value || !desktop?.update || !desktop.health)
    return;
  const now = Date.now();
  if (now >= lastCheck.value && now - lastCheck.value < 86400000)
    return;
  try {
    if (!(await desktop.health()).signedUpdates || !autoCheck.value)
      return;
    lastCheck.value = now;
    const version = await checkForUpdate();
    if (version)
      notify(`GitPulse ${version} 已发布，可在系统设置中下载`);
  }
  catch {
    // Startup remains usable offline. Manual checks display the failure.
  }
}
