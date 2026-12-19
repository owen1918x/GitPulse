import type { Project } from '@gitpulse/shared';
import { computed, ref } from 'vue';
import { useApp } from '@/client';

const busy = ref(false);
export function useLifecycle() {
  const { state, post, refresh, notify } = useApp();
  const pinned = computed(() => state.projects.filter(p => p.pinned && !p.link).sort((a, b) => a.pinned! - b.pinned!));
  async function change(data: Record<string, unknown>) {
    if (busy.value)
      return false;
    busy.value = true;
    try {
      await post('/projects/lifecycle', data);
      await refresh();
      return true;
    }
    catch (e) {
      notify(e instanceof Error ? e.message : '项目操作失败', 'error');
      return false;
    }
    finally {
      busy.value = false;
    }
  }
  function pin(p: Project) {
    const ids = pinned.value.map(item => item.id);
    return change({ action: 'pin', ids: p.pinned ? ids.filter(id => id !== p.id) : [...ids, p.id] });
  }
  function reorder(source: string, target: string) {
    const ids = pinned.value.map(p => p.id);
    const start = ids.indexOf(source);
    const end = ids.indexOf(target);
    if (start < 0 || end < 0 || start === end)
      return;
    ids.splice(start, 1);
    ids.splice(end, 0, source);
    return change({ action: 'pin', ids });
  }
  return { busy, pin, pinned, reorder, change };
}
