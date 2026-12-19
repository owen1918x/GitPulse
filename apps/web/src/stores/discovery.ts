import type { Project } from '@gitpulse/shared';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { useApp } from '@/client';

function key(s: string) {
  const path = s.replaceAll('\\', '/');
  return /^[a-z]:/i.test(path) || path.startsWith('//') ? path.toLowerCase() : path;
}
export const useDiscovery = defineStore('discovery', () => {
  const { state, post, notify } = useApp();
  const found = ref<Project[]>([]);
  const busy = ref(false);
  const pending = computed(() =>
    found.value.filter((p) => {
      const path = key(p.path);
      return (
        ![...state.projects, ...(state.removedProjects ?? [])].some(r => key(r.path) === path)
        && !state.config.excluded.some(s => (s.endsWith('/') ? path.startsWith(key(s)) : key(s) === path))
      );
    }),
  );
  async function check() {
    if (!state.config.roots.length || busy.value)
      return;
    busy.value = true;
    try {
      found.value = await post<Project[]>('/scan', { roots: state.config.roots });
    }
    catch {
      notify('部分目录不可用，请在项目管理中重新扫描', 'warning');
    }
    finally {
      busy.value = false;
    }
  }
  return { check, busy, pending };
});
