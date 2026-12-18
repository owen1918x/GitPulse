import type { Project } from '@gitpulse/shared';
import type { ScanNode } from '../scanTree';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useApp } from '@/client';
import { pathKey, under } from '../paths';
import { buildScanTree } from '../scanTree';
import { useProjects } from './useProjects';

export function useScan() {
  const { projects, old, duplicate, when } = useProjects();
  const { state, post, refresh, notify, save } = useApp();
  const route = useRoute();
  const router = useRouter();
  const scanning = ref(false);
  const busy = ref(false);
  let generation = 0;
  const roots = ref('');
  const term = ref('');
  const found = ref<Project[] | null>(null);
  const chosen = ref(new Set<string>());
  const excluded = ref(new Set<string>());
  const collapsed = ref(new Set<string>());
  function openScan() {
    generation++;
    roots.value = state.config.roots.join('\n');
    term.value = '';
    found.value = null;
    collapsed.value.clear();
    scanning.value = true;
  }
  watch(
    () => route.query.scan,
    (value) => {
      if (value)
        openScan();
    },
    { immediate: true },
  );
  function closeScan() {
    generation++;
    scanning.value = false;
    if (route.query.scan)
      void router.replace('/projects');
  }
  const directories = computed(() => [
    ...new Set(
      roots.value
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean),
    ),
  ]);
  async function pick() {
    const session = generation;
    const { path } = await post<{ path: string }>('/pick');
    if (path && scanning.value && generation === session && !busy.value) {
      roots.value = [...directories.value, path].join('\n');
      found.value = null;
    }
  }
  function isExcluded(path: string) {
    return [...excluded.value].some(rule =>
      rule.endsWith('/') ? under(path, rule) : pathKey(path) === pathKey(rule),
    );
  }
  async function preview() {
    if (busy.value)
      return;
    const token = ++generation;
    const initialRoots = roots.value;
    busy.value = true;
    found.value = null;
    try {
      const { roots: resolved, projects: list } = await post<{ roots: string[], projects: Project[] }>('/scan', { roots: directories.value, includeRoots: true });
      if (token !== generation || initialRoots !== roots.value || !scanning.value)
        return;
      // Match the canonical paths returned by Git even for Windows short names and junctions.
      roots.value = resolved.join('\n');
      excluded.value = new Set(state.config.excluded);
      found.value = list.map((p) => {
        // After a move, the original path-derived ID stays with the old history.
        const matching = projects.value.find(q => pathKey(q.path) === pathKey(p.path));
        if (matching)
          p.id = matching.id;
        else if (old(p))
          p.id = crypto.randomUUID();
        const prior = old(p);
        return prior ? { ...p, name: prior.name, link: prior.link, sync: prior.sync } : p;
      });
      chosen.value = new Set(
        list
          .filter(p => !isExcluded(p.path) && (old(p)?.enabled ?? !state.config.roots.length))
          .map(p => p.id),
      );
    }
    finally {
      busy.value = false;
    }
  }
  const tree = computed(() =>
    buildScanTree(directories.value, found.value ?? [], term.value, collapsed.value),
  );
  function toggleFolder(path: string) {
    if (collapsed.value.has(path))
      collapsed.value.delete(path);
    else collapsed.value.add(path);
  }
  function count(n: ScanNode) {
    return n.children.filter(p => chosen.value.has(p.id)).length;
  }
  function choose(n: ScanNode, on: boolean) {
    const path = n.path;
    for (const p of n.children) {
      if (on)
        chosen.value.add(p.id);
      else chosen.value.delete(p.id);
    }
    // A search acts only on visible projects and never excludes unseen descendants.
    if (!on && !n.project && !term.value.trim())
      excluded.value.add(`${pathKey(path)}/`);
    if (on) {
      for (const rule of [...excluded.value]) {
        if (
          n.children.some(p => under(p.path, rule))
          || (!n.project && !term.value.trim() && under(rule, path))
        ) {
          excluded.value.delete(rule);
        }
      }
    }
  }
  async function apply() {
    if (!found.value || busy.value)
      return;
    const active = generation;
    const selectedRoots = directories.value;
    const selectedCount = chosen.value.size;
    busy.value = true;
    try {
      const list = found.value.map((p) => {
        const previous = old(p);
        const enabled = chosen.value.has(p.id);
        if (!enabled && !isExcluded(p.path))
          excluded.value.add(p.path);
        return {
          ...(previous || p),
          branch: p.branch,
          refs: p.refs,
          latest: p.latest,
          remote: p.remote,
          common: p.common,
          enabled,
          link: p.link,
          sync: p.sync,
        };
      });
      const missing = projects.value.filter(
        p => directories.value.some(root => under(p.path, root)) && !list.some(q => q.id === p.id),
      );
      await post(
        '/projects',
        list.filter(p => p.enabled || old(p)),
      );
      state.config.roots = selectedRoots;
      state.config.excluded = [...excluded.value];
      await save();
      if (missing.some(p => p.enabled))
        await post('/sync', { ids: missing.filter(p => p.enabled).map(p => p.id) });
      await refresh();
      if (active === generation)
        closeScan();
      notify(`已选择 ${selectedCount} 个项目，新项目正在后台建立索引`);
    }
    finally {
      busy.value = false;
    }
  }
  return {
    state,
    pick,
    term,
    busy,
    found,
    roots,
    chosen,
    directories,
    preview,
    tree,
    toggleFolder,
    collapsed,
    count,
    choose,
    when,
    old,
    isExcluded,
    duplicate,
    apply,
    closeScan,
    scanning,
    openScan,
  };
}
