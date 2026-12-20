import type { DailyChanges } from '@gitpulse/shared';
import { ref, watch } from 'vue';
import { revision, useApp } from '@/client';

export function useDailyChanges(source: () => string | undefined) {
  const { post } = useApp();
  const changes = ref<DailyChanges>();
  const failed = ref(false);
  const retry = ref(0);
  watch([source, revision, retry], async ([id], previous, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    if (previous[0] !== id)
      changes.value = undefined;
    failed.value = false;
    if (!id)
      return;
    try {
      const result = await post<DailyChanges>('/reports/daily-preview', { id });
      if (active)
        changes.value = result;
    }
    catch {
      if (active) {
        changes.value = undefined;
        failed.value = true;
      }
    }
  }, { immediate: true });
  return { changes, failed, reload: () => retry.value++ };
}
