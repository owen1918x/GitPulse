<script setup lang="ts">
import type {
  ChangedFileEntry,
  DiffSummaryResponse,
  DirEntry,
  Project,
  SearchFileHit,
} from '@gitpulse/shared';
import type {
  ContextMenuAnchorRect,
  ContextMenuItem,
  FileTreeLoadConnection,
  FileTreeRowDecoration,
  GitStatus,
  GitStatusEntry,
} from '@pierre/trees';
import { FileTree } from '@pierre/trees';
import { useDebounceFn, useStorage } from '@vueuse/core';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Filter,
  FolderGit2,
  FolderOpen,
  GitCompareArrows,
  Pin,
  RefreshCw,
  Search,
  X,
} from 'lucide-vue-next';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { fetchDirectoryTree, revealInFolder, searchFiles } from '@/api/projectFiles';
import { useResolvedDark } from '@/components/editor/pierreWorker';
import { Button, Input, SelectField } from '@/components/ui';
import { density, desktop } from '@/layouts/desktop';
import { notify } from '@/services/notify';
import { ancestorDirs } from '@/stores/projectFiles';
import { basename, dirname } from '@/utils/projectPath';

const props = defineProps<{
  projects: Project[]
  projectId: string
  activePath: string | null
  diffSummary: DiffSummaryResponse | null
  diffLoading?: boolean
  showChangedSection: boolean
  hideGeneratedFiles: boolean
}>();

const emit = defineEmits<{
  'update:projectId': [id: string]
  'update:showChangedSection': [value: boolean]
  'update:hideGeneratedFiles': [value: boolean]
  'openFile': [payload: { path: string, isPreview: boolean, showChanges?: boolean }]
  'refresh': []
}>();

const TREE_MIN = 200;
const TREE_MAX = 420;
const TREE_DEFAULT = 260;
const storedWidth = useStorage('gp-workspace-tree-width', TREE_DEFAULT);
const clampWidth = (value: number) => Math.max(TREE_MIN, Math.min(TREE_MAX, Math.round(Number.isFinite(value) ? value : TREE_DEFAULT)));
const treeWidth = computed({
  get: () => clampWidth(storedWidth.value),
  set: (value: number) => { storedWidth.value = clampWidth(value); },
});
const isDark = useResolvedDark();
const paneRef = ref<HTMLElement>();
const hostRef = ref<HTMLElement>();
const menuRef = ref<HTMLElement>();
const resizing = ref(false);
let stopResize: (() => void) | null = null;
let lastSecondaryPointer = Number.NEGATIVE_INFINITY;

const searchQuery = ref('');
const searchResults = ref<SearchFileHit[]>([]);
const searchMode = ref<'fuzzy' | 'glob'>('fuzzy');
const searchTruncated = ref(false);
const searchLoading = ref(false);
const searchError = ref<string | null>(null);
const rootLoading = ref(false);
const rootError = ref<string | null>(null);
const changedExpanded = ref(true);

const contextMenu = ref<{
  item: ContextMenuItem
  rect: ContextMenuAnchorRect
  close: (opts?: { restoreFocus?: boolean }) => void
} | null>(null);

const contextMenuStyle = computed(() => {
  if (!contextMenu.value)
    return undefined;
  const { left, bottom } = contextMenu.value.rect;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  return {
    left: `${Math.min(vw - 208, Math.max(8, left))}px`,
    top: `${Math.min(vh - 200, Math.max(8, bottom + 4))}px`,
  };
});

const currentProject = computed(() =>
  props.projects.find(p => p.id === props.projectId) ?? null,
);

const projectOptions = computed(() =>
  props.projects.map(p => ({
    value: p.id,
    label: `${p.name}${p.link ? '（副本）' : ''}${p.branch ? ` · ${p.branch}` : ''}`,
  })),
);

const selectedProjectModel = computed({
  get: () => props.projectId,
  set: (val: string) => emit('update:projectId', val),
});

const GENERATED_PATTERNS = [
  /^node_modules\/?$/,
  /^dist\/?$/,
  /^build\/?$/,
  /^\.next\/?$/,
  /^\.nuxt\/?$/,
  /^coverage\/?$/,
  /^\.turbo\/?$/,
  /^\.cache\/?$/,
  /^pnpm-lock\.yaml$/,
  /^package-lock\.json$/,
  /^yarn\.lock$/,
  /^bun\.lockb?$/,
  /\.min\.(?:js|css)$/,
  /\.map$/,
  /^\.DS_Store$/,
  /^Thumbs\.db$/,
];

function isGeneratedEntry(entry: DirEntry): boolean {
  return GENERATED_PATTERNS.some(re => re.test(entry.name));
}

function shouldShowEntry(entry: DirEntry): boolean {
  if (!props.hideGeneratedFiles)
    return true;
  return !isGeneratedEntry(entry);
}

const changedFiles = computed<ChangedFileEntry[]>(() => {
  const files = props.diffSummary?.files ?? [];
  if (!props.hideGeneratedFiles)
    return files;
  return files.filter(f => !GENERATED_PATTERNS.some(re => re.test(basename(f.path))));
});

const changedMap = computed(() => {
  const map = new Map<string, ChangedFileEntry>();
  for (const f of props.diffSummary?.files ?? [])
    map.set(f.path, f);
  return map;
});

function mapGitStatus(kind: ChangedFileEntry['changeKind']): GitStatus {
  switch (kind) {
    case 'added':
      return 'added';
    case 'deleted':
      return 'deleted';
    case 'renamed':
      return 'renamed';
    case 'untracked':
      return 'untracked';
    default:
      return 'modified';
  }
}

function statusLetter(kind: ChangedFileEntry['changeKind']): string {
  switch (kind) {
    case 'added':
      return 'A';
    case 'deleted':
      return 'D';
    case 'renamed':
      return 'R';
    case 'untracked':
      return '?';
    case 'unmerged':
      return 'U';
    default:
      return 'M';
  }
}

// Local listing cache keyed by directory relative path ('' for root)
const loadedListings = new Map<string, DirEntry[]>();
let treeInst: FileTree | null = null;
let loadConn: FileTreeLoadConnection | null = null;
let suppressSelectionEvent = false;
let loadSeq = 0;
let searchController: AbortController | null = null;
function buildTreeUnsafeCss(dark: boolean): string {
  return `
:host {
  color-scheme: ${dark ? 'dark' : 'light'} !important;
  font-family: var(--font-sans, 'OpenAI Sans', system-ui, sans-serif);
  --trees-font-family: var(--font-sans, 'OpenAI Sans', system-ui, sans-serif);
  --trees-font-size: 13px;
  --trees-bg-override: transparent;
}
`;
}

function toListingPage(entries: DirEntry[]) {
  const visible = entries.filter(shouldShowEntry);
  const paths: string[] = [];
  const unloadedDirectories: string[] = [];
  for (const e of visible) {
    if (e.type === 'directory') {
      const dirPath = e.path.endsWith('/') ? e.path : `${e.path}/`;
      paths.push(dirPath);
      if (!loadedListings.has(e.path))
        unloadedDirectories.push(dirPath);
    }
    else {
      paths.push(e.path);
    }
  }
  return { paths, unloadedDirectories };
}

function buildCombinedInitialInput() {
  const paths: string[] = [];
  const unloadedDirectories: string[] = [];
  const rootEntries = loadedListings.get('') ?? [];

  const visit = (dirKey: string, entries: DirEntry[]) => {
    for (const e of entries.filter(shouldShowEntry)) {
      if (e.type === 'directory') {
        const dirPath = e.path.endsWith('/') ? e.path : `${e.path}/`;
        const cachedChildren = loadedListings.get(e.path);
        if (cachedChildren) {
          paths.push(dirPath);
          visit(e.path, cachedChildren);
        }
        else {
          paths.push(dirPath);
          unloadedDirectories.push(dirPath);
        }
      }
      else {
        paths.push(e.path);
      }
    }
    void dirKey;
  };
  visit('', rootEntries);
  return { paths, unloadedDirectories };
}

function buildGitStatusEntries(): GitStatusEntry[] {
  return (props.diffSummary?.files ?? []).map(f => ({
    path: f.path,
    status: mapGitStatus(f.changeKind),
  }));
}

function destroyTree() {
  contextMenu.value = null;
  try {
    loadConn?.dispose();
  }
  catch {}
  loadConn = null;
  try {
    treeInst?.cleanUp();
  }
  catch {}
  treeInst = null;
  if (hostRef.value)
    hostRef.value.replaceChildren();
}

function mountTree(preserveExpanded?: readonly string[]) {
  const prevExpanded = preserveExpanded ?? treeInst?.getExpandedPaths() ?? [];
  destroyTree();

  const host = hostRef.value;
  if (!host || !props.projectId)
    return;

  const { paths, unloadedDirectories } = buildCombinedInitialInput();
  const wrapper = document.createElement('div');
  wrapper.className = 'pierre-tree-wrap';
  host.appendChild(wrapper);

  const inst = new FileTree({
    paths,
    unloadedDirectories,
    initialExpandedPaths: prevExpanded,
    initialSelectedPaths: props.activePath ? [props.activePath] : [],
    flattenEmptyDirectories: true,
    stickyFolders: true,
    itemHeight: density.value === 'compact' ? 28 : 32,
    density: density.value === 'compact' ? 0.88 : 1,
    search: false,
    gitStatus: buildGitStatusEntries(),
    unsafeCSS: buildTreeUnsafeCss(isDark.value),
    labels: {
      folderLoading: '加载中…',
      folderLoadError: '目录加载失败',
      containsGitStatusTitle: '包含未提交变更',
      gitStatusTitles: {
        added: '新增',
        modified: '已修改',
        deleted: '已删除',
        renamed: '已重命名',
        untracked: '未追踪',
        ignored: '已忽略',
      },
    },
    renderRowDecoration({ item }): FileTreeRowDecoration | null {
      if (item.kind !== 'file')
        return null;
      const changed = changedMap.value.get(item.path);
      if (!changed || (changed.additions === 0 && changed.deletions === 0))
        return null;
      const parts: { text: string, color?: string }[] = [];
      if (changed.additions > 0)
        parts.push({ text: `+${changed.additions}`, color: 'var(--color-text-success)' });
      if (changed.deletions > 0)
        parts.push({ text: `-${changed.deletions}`, color: 'var(--color-text-danger)' });
      return {
        text: `${changed.additions > 0 ? `+${changed.additions}` : ''} ${changed.deletions > 0 ? `-${changed.deletions}` : ''}`.trim(),
        parts,
      };
    },
    onSelectionChange(selected) {
      if (suppressSelectionEvent || !selected.length)
        return;
      const target = selected[0];
      if (!target || target.endsWith('/'))
        return;
      const handle = inst.getItem(target);
      if (handle?.isDirectory())
        return;
      emit('openFile', { path: target, isPreview: true });
    },
    composition: {
      contextMenu: {
        enabled: true,
        triggerMode: 'right-click',
        buttonVisibility: 'when-needed',
        onOpen(item, ctx) {
          contextMenu.value = { item, rect: ctx.anchorRect, close: ctx.close };
          const byPointer = performance.now() - lastSecondaryPointer < 1000;
          void nextTick(() => (byPointer ? menuRef.value : menuItems()[0])?.focus());
        },
        onClose() {
          contextMenu.value = null;
        },
      },
    },
  });

  loadConn = inst.loadOnExpand(async (dirPath, { signal }) => {
    const cleanDir = dirPath.replace(/\/+$/, '');
    const res = await fetchDirectoryTree(props.projectId, cleanDir, true, signal);
    loadedListings.set(cleanDir, res.entries);
    return toListingPage(res.entries);
  });

  inst.render({ containerWrapper: wrapper });
  treeInst = inst;
}

async function loadRootDirectory(resetCache = true) {
  if (!props.projectId) {
    destroyTree();
    return;
  }
  const seq = ++loadSeq;
  rootLoading.value = true;
  rootError.value = null;
  if (resetCache)
    loadedListings.clear();

  try {
    const res = await fetchDirectoryTree(props.projectId, '', true);
    if (seq !== loadSeq)
      return;
    loadedListings.set('', res.entries);
    mountTree(resetCache ? [] : undefined);
    if (props.activePath)
      await revealPath(props.activePath);
  }
  catch (err) {
    if (seq !== loadSeq)
      return;
    rootError.value = err instanceof Error ? err.message : '加载目录失败';
    destroyTree();
  }
  finally {
    if (seq === loadSeq)
      rootLoading.value = false;
  }
}

async function revealPath(filePath: string) {
  if (!props.projectId || !treeInst)
    return;
  const dirs = ancestorDirs(filePath);
  let loadedAny = false;
  for (const dir of dirs) {
    if (!loadedListings.has(dir)) {
      try {
        const res = await fetchDirectoryTree(props.projectId, dir, true);
        loadedListings.set(dir, res.entries);
        loadedAny = true;
      }
      catch {
        break;
      }
    }
  }
  if (loadedAny) {
    const expanded = new Set([...(treeInst.getExpandedPaths() ?? []), ...dirs.map(d => `${d}/`)]);
    mountTree([...expanded]);
  }
  else if (dirs.length) {
    const expanded = new Set([...treeInst.getExpandedPaths(), ...dirs.map(d => `${d}/`)]);
    treeInst.setExpandedPaths([...expanded]);
  }
  suppressSelectionEvent = true;
  try {
    const handle = treeInst?.getItem(filePath);
    handle?.select();
    treeInst?.scrollToPath(filePath, { offset: 'nearest' });
  }
  finally {
    suppressSelectionEvent = false;
  }
}

function focusSearch() {
  const input = paneRef.value?.querySelector<HTMLInputElement>('.tree-search input');
  input?.focus();
  input?.select();
}

defineExpose({ focusSearch });

function onTreePointerDown(event: PointerEvent) {
  if (event.button === 2 || event.ctrlKey || event.pointerType === 'touch')
    lastSecondaryPointer = performance.now();
}

function onTreeDblClick(event: MouseEvent) {
  const row = event.composedPath().find((node): node is HTMLElement => node instanceof HTMLElement && !!node.dataset.itemPath);
  const path = row?.dataset.itemPath;
  if (path && !path.endsWith('/') && !treeInst?.getItem(path)?.isDirectory())
    emit('openFile', { path, isPreview: false });
}

const runSearch = useDebounceFn(async (q: string) => {
  searchController?.abort();
  const trimmed = q.trim();
  if (!trimmed || !props.projectId) {
    searchResults.value = [];
    searchTruncated.value = false;
    searchError.value = null;
    searchLoading.value = false;
    return;
  }
  const ctrl = new AbortController();
  searchController = ctrl;
  searchLoading.value = true;
  searchError.value = null;
  try {
    const res = await searchFiles(props.projectId, trimmed, 'auto', ctrl.signal);
    if (ctrl.signal.aborted)
      return;
    searchResults.value = res.entries;
    searchMode.value = res.mode;
    searchTruncated.value = res.truncated;
  }
  catch (err) {
    if (ctrl.signal.aborted)
      return;
    searchError.value = err instanceof Error ? err.message : '搜索失败';
  }
  finally {
    if (!ctrl.signal.aborted)
      searchLoading.value = false;
  }
}, 250);

watch(searchQuery, q => void runSearch(q));

function clearSearch() {
  searchQuery.value = '';
  searchResults.value = [];
  searchError.value = null;
  searchTruncated.value = false;
}

function refreshAll() {
  emit('refresh');
  void loadRootDirectory(false);
}

function closeContextMenu() {
  contextMenu.value?.close();
  contextMenu.value = null;
}

function menuItems() {
  return [...menuRef.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []];
}

function onMenuPointerMove(event: PointerEvent) {
  const item = (event.target as HTMLElement).closest<HTMLElement>('[role="menuitem"]');
  if (item && item !== document.activeElement)
    item.focus();
}

function setHighlight(event: FocusEvent, on: boolean) {
  const item = (event.target as HTMLElement).closest('[role="menuitem"]');
  item?.toggleAttribute('data-highlighted', on);
}

function onMenuKeydown(event: KeyboardEvent) {
  const items = menuItems();
  const current = items.indexOf(document.activeElement as HTMLElement);
  const focusAt = (index: number) => items[(index + items.length) % items.length]?.focus();
  if (event.key === 'ArrowDown')
    focusAt(current + 1);
  else if (event.key === 'ArrowUp')
    focusAt(current < 0 ? -1 : current - 1);
  else if (event.key === 'Home')
    focusAt(0);
  else if (event.key === 'End')
    focusAt(-1);
  else if (event.key === 'Tab')
    closeContextMenu();
  else
    return;
  event.preventDefault();
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify(`${label}已复制`);
  }
  catch {
    notify('复制失败', 'error');
  }
}

function joinAbsPath(relPath: string): string {
  const root = currentProject.value?.path ?? '';
  if (!root)
    return relPath;
  const sep = root.includes('\\') ? '\\' : '/';
  const normalizedRel = sep === '\\' ? relPath.replaceAll('/', '\\') : relPath;
  return `${root.replace(/[\\/]+$/, '')}${sep}${normalizedRel.replace(/^[\\/]+/, '')}`;
}

async function reveal(path: string) {
  try {
    await revealInFolder(props.projectId, path);
  }
  catch (error) {
    notify(error instanceof Error ? error.message : '无法在资源管理器中显示', 'error');
  }
}

function runContextAction(action: 'open' | 'pin' | 'diff' | 'copy-rel' | 'copy-abs' | 'reveal') {
  const menu = contextMenu.value;
  if (!menu)
    return;
  const cleanPath = menu.item.path.replace(/\/+$/, '');
  closeContextMenu();
  if (action === 'open')
    emit('openFile', { path: cleanPath, isPreview: true });
  else if (action === 'pin')
    emit('openFile', { path: cleanPath, isPreview: false });
  else if (action === 'diff')
    emit('openFile', { path: cleanPath, isPreview: false, showChanges: true });
  else if (action === 'copy-rel')
    void copyText(cleanPath, '相对路径');
  else if (action === 'copy-abs')
    void copyText(joinAbsPath(cleanPath), '绝对路径');
  else if (action === 'reveal')
    void reveal(cleanPath);
}

// Left-edge drag-to-resize (tree sits on the right side of /files)
function startResize(event: PointerEvent) {
  if (event.button !== 0)
    return;
  event.preventDefault();
  stopResize?.();
  const startX = event.clientX;
  const startWidth = treeWidth.value;
  resizing.value = true;
  document.body.style.userSelect = 'none';
  document.body.style.cursor = 'col-resize';

  const onMove = (e: PointerEvent) => {
    treeWidth.value = startWidth + (startX - e.clientX);
  };
  const onUp = () => {
    resizing.value = false;
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    stopResize = null;
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  stopResize = onUp;
}

function onResizeKeydown(event: KeyboardEvent) {
  const step = event.shiftKey ? 40 : 10;
  if (event.key === 'ArrowLeft')
    treeWidth.value += step;
  else if (event.key === 'ArrowRight')
    treeWidth.value -= step;
  else if (event.key === 'Home')
    treeWidth.value = TREE_MIN;
  else if (event.key === 'End')
    treeWidth.value = TREE_MAX;
  else
    return;
  event.preventDefault();
}

watch(() => props.projectId, () => {
  clearSearch();
  void loadRootDirectory(true);
});

watch(() => props.hideGeneratedFiles, () => {
  if (loadedListings.has(''))
    mountTree();
});

watch([isDark, density], () => {
  if (loadedListings.has(''))
    mountTree();
});

watch(() => props.diffSummary, () => {
  if (treeInst) {
    treeInst.setGitStatus(buildGitStatusEntries());
  }
});

watch(() => props.activePath, (next) => {
  if (next && treeInst)
    void revealPath(next);
});

onMounted(() => {
  if (props.projectId)
    void loadRootDirectory(true);
});

onBeforeUnmount(() => {
  stopResize?.();
  searchController?.abort();
  destroyTree();
});
</script>

<template>
  <aside
    id="project-file-tree"
    ref="paneRef"
    class="file-tree-pane"
    :class="{ resizing }"
    :style="{ width: `${treeWidth}px` }"
    aria-label="项目文件树"
  >
    <div
      class="tree-resize-handle"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      aria-controls="project-file-tree"
      aria-label="调整文件树宽度"
      :aria-valuenow="treeWidth"
      :aria-valuemin="TREE_MIN"
      :aria-valuemax="TREE_MAX"
      @pointerdown="startResize"
      @keydown="onResizeKeydown"
    />

    <header class="tree-header">
      <div class="project-select-wrap" :title="currentProject?.path || '选择仓库副本'">
        <FolderGit2 :size="14" class="project-icon" />
        <SelectField
          v-model="selectedProjectModel"
          :options="projectOptions"
          aria-label="选择仓库副本"
          placeholder="选择仓库副本"
        />
      </div>
      <div class="tree-header-actions">
        <Button
          variant="ghost" uniform
          size="sm"
          :aria-pressed="showChangedSection"
          title="显示/隐藏变更文件区"
          @click="emit('update:showChangedSection', !showChangedSection)"
        >
          <GitCompareArrows :size="14" />
        </Button>
        <Button
          variant="ghost" uniform
          size="sm"
          :aria-pressed="hideGeneratedFiles"
          title="隐藏常见构建产物与锁文件"
          @click="emit('update:hideGeneratedFiles', !hideGeneratedFiles)"
        >
          <Filter :size="14" />
        </Button>
        <Button
          variant="ghost" uniform
          size="sm"
          :disabled="rootLoading || diffLoading"
          title="刷新文件树与 Git 状态"
          @click="refreshAll"
        >
          <RefreshCw :size="14" :class="{ spin: rootLoading || diffLoading }" />
        </Button>
      </div>
    </header>

    <div class="tree-search">
      <Search :size="13" class="search-icon" />
      <Input
        v-model="searchQuery"
        placeholder="搜索文件或 *.ts…"
        aria-label="搜索项目文件"
        class="search-input"
      />
      <span v-if="searchQuery.trim() && !searchLoading" class="mode-tag">
        {{ searchMode === 'glob' ? 'Glob' : '模糊' }}
      </span>
      <button
        v-if="searchQuery"
        type="button"
        class="search-clear"
        aria-label="清空搜索"
        @click="clearSearch"
      >
        <X :size="12" />
      </button>
    </div>

    <!-- Search Results Panel (preserves browse tree state) -->
    <div v-if="searchQuery.trim()" class="search-results scrollbar-on-hover">
      <p v-if="searchLoading" class="tree-state muted">
        正在搜索…
      </p>
      <div v-else-if="searchError" class="tree-state">
        <span>{{ searchError }}</span>
        <Button variant="outline" size="sm" @click="runSearch(searchQuery)">
          重试
        </Button>
      </div>
      <p v-else-if="!searchResults.length" class="tree-state muted">
        未找到匹配「{{ searchQuery.trim() }}」的文件
      </p>
      <template v-else>
        <p v-if="searchTruncated" class="search-hint muted">
          仅展示前 {{ searchResults.length }} 条高相关匹配，可输入更具体路径缩小范围。
        </p>
        <ul class="flat-file-list">
          <li v-for="hit in searchResults" :key="hit.path">
            <button
              type="button"
              class="flat-file-row"
              :class="{ active: hit.path === activePath }"
              :title="hit.path"
              @click="emit('openFile', { path: hit.path, isPreview: true })"
              @dblclick="emit('openFile', { path: hit.path, isPreview: false })"
            >
              <FileCode2 :size="13" class="row-icon" />
              <span class="row-name">{{ basename(hit.path) }}</span>
              <span v-if="dirname(hit.path)" class="row-dir">{{ dirname(hit.path) }}</span>
            </button>
          </li>
        </ul>
      </template>
    </div>

    <!-- Browse Mode: Changed Files + Full Tree -->
    <div v-else class="tree-scroll-body scrollbar-on-hover">
      <section v-if="showChangedSection && changedFiles.length" class="changed-section">
        <button
          type="button"
          class="section-toggle"
          :aria-expanded="changedExpanded"
          @click="changedExpanded = !changedExpanded"
        >
          <ChevronDown v-if="changedExpanded" :size="13" />
          <ChevronRight v-else :size="13" />
          <span>变更文件</span>
          <span class="count-pill">{{ changedFiles.length }}</span>
          <span class="grow" />
          <span v-if="diffSummary" class="diff-totals">
            <span v-if="diffSummary.totalAdditions > 0" class="add">+{{ diffSummary.totalAdditions }}</span>
            <span v-if="diffSummary.totalDeletions > 0" class="del">-{{ diffSummary.totalDeletions }}</span>
          </span>
        </button>

        <ul v-if="changedExpanded" class="flat-file-list changed-list">
          <li v-for="file in changedFiles" :key="file.path">
            <button
              type="button"
              class="flat-file-row"
              :class="{ active: file.path === activePath }"
              :title="file.path"
              @click="emit('openFile', { path: file.path, isPreview: true, showChanges: true })"
              @dblclick="emit('openFile', { path: file.path, isPreview: false, showChanges: true })"
            >
              <span class="status-badge" :class="`st-${file.changeKind}`">{{ statusLetter(file.changeKind) }}</span>
              <span class="row-name">{{ basename(file.path) }}</span>
              <span v-if="dirname(file.path)" class="row-dir">{{ dirname(file.path) }}</span>
              <span v-if="file.additions > 0 || file.deletions > 0" class="row-stats">
                <span v-if="file.additions > 0" class="add">+{{ file.additions }}</span>
                <span v-if="file.deletions > 0" class="del">-{{ file.deletions }}</span>
              </span>
            </button>
          </li>
        </ul>
      </section>

      <section class="all-files-section">
        <div class="section-label">
          <span>全部文件</span>
          <span v-if="currentProject?.branch" class="branch-badge" :title="currentProject.path">
            {{ currentProject.branch }}
          </span>
        </div>

        <p v-if="rootLoading && !loadedListings.size" class="tree-state muted">
          正在读取目录…
        </p>
        <div v-else-if="rootError" class="tree-state">
          <span>{{ rootError }}</span>
          <Button variant="outline" size="sm" @click="loadRootDirectory(true)">
            重试
          </Button>
        </div>
        <div
          ref="hostRef"
          class="pierre-tree-host"
          @pointerdown.capture="onTreePointerDown"
          @dblclick="onTreeDblClick"
        />
      </section>
    </div>

    <Teleport to="body">
      <div
        v-if="contextMenu"
        ref="menuRef"
        class="codex-menu tree-context-menu"
        data-file-tree-context-menu-root="true"
        role="menu"
        :aria-label="contextMenu.item.name"
        tabindex="-1"
        :style="contextMenuStyle"
        @keydown="onMenuKeydown"
        @pointermove="onMenuPointerMove"
        @pointerleave="menuRef?.focus()"
        @focusin="setHighlight($event, true)"
        @focusout="setHighlight($event, false)"
      >
        <template v-if="contextMenu.item.kind === 'file'">
          <button type="button" role="menuitem" tabindex="-1" class="ctx-item" @click="runContextAction('open')">
            <FileCode2 :size="14" />打开文件
          </button>
          <button type="button" role="menuitem" tabindex="-1" class="ctx-item" @click="runContextAction('pin')">
            <Pin :size="14" />在固定标签页打开
          </button>
          <button type="button" role="menuitem" tabindex="-1" class="ctx-item" @click="runContextAction('diff')">
            <GitCompareArrows :size="14" />查看 Git 差异
          </button>
          <div class="ctx-sep" role="separator" />
        </template>
        <button type="button" role="menuitem" tabindex="-1" class="ctx-item" @click="runContextAction('copy-rel')">
          <Copy :size="14" />复制相对路径
        </button>
        <button type="button" role="menuitem" tabindex="-1" class="ctx-item" @click="runContextAction('copy-abs')">
          <Copy :size="14" />复制绝对路径
        </button>
        <template v-if="desktop">
          <div class="ctx-sep" role="separator" />
          <button type="button" role="menuitem" tabindex="-1" class="ctx-item" @click="runContextAction('reveal')">
            <FolderOpen :size="14" />在资源管理器中显示
          </button>
        </template>
      </div>
    </Teleport>
  </aside>
</template>

<style scoped>
.file-tree-pane {
  position: relative;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  min-width: 200px;
  max-width: 420px;
  height: 100%;
  min-height: 0;
  background: var(--color-surface-secondary);
  border-left: var(--hairline) solid var(--color-border);
  user-select: none;
}
.tree-resize-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -6px;
  width: 12px;
  z-index: 10;
  cursor: col-resize;
}
.tree-resize-handle::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 5px;
  width: 2px;
  background: transparent;
  transition: background 120ms ease 150ms;
}
.tree-resize-handle:focus {
  outline: none;
}
.tree-resize-handle:hover::after,
.file-tree-pane.resizing .tree-resize-handle::after {
  background: var(--color-border-strong);
}
.tree-resize-handle:focus-visible::after {
  background: var(--color-ring);
  transition-delay: 0s;
}
.tree-header {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  min-height: 40px;
  padding: 0 8px 0 10px;
  border-bottom: var(--hairline) solid var(--color-border);
  flex-shrink: 0;
}
.project-select-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.project-icon {
  flex-shrink: 0;
  color: var(--color-text-secondary);
}
.tree-header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
.tree-header-actions :deep(button) {
  width: 26px;
  height: 26px;
  min-height: 26px;
  padding: 0;
}
.tree-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
  flex-shrink: 0;
}
.search-icon {
  position: absolute;
  left: 16px;
  color: var(--color-text-tertiary);
  pointer-events: none;
}
.search-input {
  flex: 1;
  padding-left: 26px !important;
  padding-right: 52px !important;
  min-height: 28px !important;
  font-size: 12px !important;
}
.mode-tag {
  position: absolute;
  right: 30px;
  font-size: 10px;
  color: var(--color-text-tertiary);
  background: var(--color-surface-tertiary);
  padding: 1px 5px;
  border-radius: var(--radius-xs);
  pointer-events: none;
}
.search-clear {
  position: absolute;
  right: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  min-height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-tertiary);
}
.search-clear:hover {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text);
}
.tree-scroll-body,
.search-results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
}
.tree-scroll-body {
  overflow-y: hidden;
}
.changed-section {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  max-height: max(72px, 40%);
  border-bottom: var(--hairline) solid var(--color-border-subtle);
  padding-bottom: 4px;
}
.changed-list {
  min-height: 0;
  overflow-y: auto;
}
.section-toggle,
.section-label {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 10px;
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-secondary);
  background: transparent;
  border: 0;
  text-align: left;
  min-height: 26px;
}
.section-toggle:hover {
  color: var(--color-text);
}
.count-pill {
  font-size: 10px;
  padding: 0 5px;
  border-radius: var(--radius-full);
  background: var(--color-surface-tertiary);
  color: var(--color-text-secondary);
}
.diff-totals,
.row-stats {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 11px;
  flex-shrink: 0;
}
.add {
  color: var(--color-text-success);
}
.del {
  color: var(--color-text-danger);
}
.branch-badge {
  margin-left: auto;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--color-text-tertiary);
}
.flat-file-list {
  list-style: none;
  margin: 0;
  padding: 2px 6px;
}
.flat-file-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  padding: 3px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text);
  font-size: 12.5px;
  font-weight: var(--font-ui-weight);
  text-align: left;
}
.flat-file-row:hover {
  background: var(--color-background-secondary-ghost-hover);
}
.flat-file-row.active {
  background: var(--color-background-secondary-ghost-active);
}
.row-icon {
  flex-shrink: 0;
  color: var(--color-text-tertiary);
}
.row-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex-shrink: 0;
  max-width: 65%;
}
.row-dir {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex: 1;
  min-width: 0;
}
.status-badge {
  width: 14px;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  flex-shrink: 0;
}
.st-added,
.st-untracked {
  color: var(--color-text-success);
}
.st-deleted {
  color: var(--color-text-danger);
}
.st-modified,
.st-renamed,
.st-unmerged {
  color: var(--color-text-warning);
}
.all-files-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.pierre-tree-host {
  position: relative;
  flex: 1;
  min-height: 0;
}
/* The tree virtualizes its rows, so its injected wrapper needs a definite height to render any. */
.pierre-tree-host :deep(.pierre-tree-wrap) {
  position: absolute;
  inset: 0 4px 12px;
}
.pierre-tree-host :deep(file-tree-container) {
  height: 100%;
}
.tree-state {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px;
  font-size: 12px;
}
.search-hint {
  padding: 6px 10px 2px;
  font-size: 11px;
}
.tree-context-menu {
  position: fixed;
  min-width: 184px;
  z-index: 220;
}
.ctx-item {
  width: 100%;
  min-height: 28px;
  padding: 5px 8px;
  border: 0;
  border-radius: var(--menu-item-radius);
  background: transparent;
  color: var(--color-text);
  font-size: var(--text-xs);
  font-weight: var(--font-ui-weight);
  justify-content: flex-start;
  gap: 8px;
}
.tree-context-menu:focus {
  outline: none;
}
.ctx-sep {
  height: 1px;
  margin: 4px 6px;
  background: var(--color-border-subtle);
}
.spin {
  animation: tree-spin 0.9s linear infinite;
}
@keyframes tree-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
