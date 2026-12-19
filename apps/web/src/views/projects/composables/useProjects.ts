import type { Project } from '@gitpulse/shared';
import { computed } from 'vue';
import { useApp } from '@/client';

type Candidate = Project & { recent?: string[] };
export function useProjects() {
  const { state, post, notify } = useApp();
  const projects = computed(() => state.projects);
  const groups = computed(() => [...new Set(projects.value.map(p => p.group).filter(Boolean))]);
  function old(p: Project) {
    return projects.value.find(item => p.id === item.id);
  }
  function duplicate(p: Candidate, candidates: Project[] = []) {
    return [...projects.value, ...candidates].find(
      (q: Candidate) =>
        q.id !== p.id
        && ((q.remote && q.remote === p.remote)
          || (q.common && q.common === p.common)
          || p.recent?.some(h => q.recent?.includes(h))),
    );
  }
  async function sync(target?: string | string[], rebuild = false) {
    // Only an explicit call without a target should queue every enabled repository.
    const ids = Array.isArray(target) ? target : target === undefined ? [] : [target];
    if (target !== undefined && !ids.length)
      return;
    await post('/sync', { ids, rebuild });
    notify('任务已加入队列，可在任务中心查看');
  }
  const when = (ts: number | string) =>
    ts ? new Date(ts).toLocaleString('zh-CN', { timeZone: state.config.zone, hour12: false }) : '—';
  return { projects, groups, old, duplicate, when, sync };
}
