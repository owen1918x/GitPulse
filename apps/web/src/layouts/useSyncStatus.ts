import { useNow } from '@vueuse/core';
import { formatInTimeZone } from 'date-fns-tz';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { syncFailed } from '@/utils/pending';

const submitting = ref(false);

export function useSyncStatus(panel: 'tray' | 'status') {
  const { state, post, refresh } = useApp();
  const now = useNow({ interval: 30000 });
  const enabled = computed(() => state.projects.filter(p => p.enabled));
  const failed = computed(() => state.projects.filter(syncFailed).length);
  const syncing = computed(() => submitting.value
    || state.tasks.some(t => /^(?:同步|重建) /.test(t.name) && !t.paused));
  const syncStatus = computed(() => {
    if (syncing.value)
      return '同步中…';
    if (failed.value)
      return `${failed.value} 个项目同步失败`;
    const last = enabled.value.reduce((time, p) => Math.max(time, p.last || 0), 0);
    if (!last)
      return panel === 'tray' ? '尚未同步' : '同步数据';
    const minutes = Math.floor((+now.value - last) / 60000);
    if (minutes < 1)
      return '刚刚同步';
    if (minutes < 60)
      return `${minutes} 分钟前同步`;
    if (panel === 'tray')
      return `${formatInTimeZone(last, state.config.zone, 'MM-dd HH:mm')} 同步`;
    return minutes < 1440
      ? `${Math.floor(minutes / 60)} 小时前同步`
      : `${Math.floor(minutes / 1440)} 天前同步`;
  });
  async function sync(afterSubmit?: () => void) {
    if (syncing.value || !enabled.value.length)
      return;
    submitting.value = true;
    try {
      await post('/sync');
      afterSubmit?.();
      await refresh();
      return true;
    }
    finally {
      submitting.value = false;
    }
  }
  return { now, enabled, failed, syncing, syncStatus, sync };
}
