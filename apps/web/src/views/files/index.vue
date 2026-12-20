<script setup lang="ts">
import type {
  BinaryFileMetadata,
  BlameResponse,
  DiffComparisonTarget,
  DiffRefsResponse,
  DiffSummaryResponse,
  FileDiffResponse,
  TextFilePayload,
} from '@gitpulse/shared';
import type { FileViewMode, ProjectFileTab } from '@/stores/projectFiles';
import { onKeyStroke, useWindowSize } from '@vueuse/core';
import {
  Copy,
  FileWarning,
  FolderOpen,
  GitCompareArrows,
  History,
  Lock,
  PanelRight,
  RefreshCw,
  Save,
} from 'lucide-vue-next';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  fetchDiffRefs,
  fetchDiffSummary,
  fetchFileBlame,
  fetchFileContent,
  fetchFileDiff,
  rawFileUrl,
  SaveFileConflictError,
  saveFileContent,
} from '@/api/projectFiles';
import { useApp } from '@/client';
import FileDiffViewer from '@/components/editor/FileDiffViewer.vue';
import LiveMarkdownEditor from '@/components/editor/LiveMarkdownEditor.vue';
import MarkdownReadonlyView from '@/components/editor/MarkdownReadonlyView.vue';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  SegmentedControl,
} from '@/components/ui';
import { fileTreeHidden, modalOpen, sidebarCollapsed } from '@/layouts/desktop';
import { confirm as confirmAction } from '@/services/dialog';
import { notify } from '@/services/notify';
import {
  isImagePath,
  isMarkdownPath,
  useProjectFilesStore,
} from '@/stores/projectFiles';
import { resolveProjectPath } from '@/utils/projectPath';
import CodeFileEditor from './components/CodeFileEditor.vue';
import ConflictReviewBanner from './components/ConflictReviewBanner.vue';
import DiffComparisonBar from './components/DiffComparisonBar.vue';
import EditorTabBar from './components/EditorTabBar.vue';
import GitBlameOverlay from './components/GitBlameOverlay.vue';
import ProjectFileTree from './components/ProjectFileTree.vue';

const { state } = useApp();
const route = useRoute();
const router = useRouter();
const store = useProjectFilesStore();
const { width: viewportWidth } = useWindowSize();

const splitRenderedRef = ref<HTMLElement>();
const diffSplit = ref(false);
const conflictSplit = ref(false);
const mdEditorRef = ref<InstanceType<typeof LiveMarkdownEditor>>();
const codeEditorRef = ref<InstanceType<typeof CodeFileEditor>>();
const treeRef = ref<InstanceType<typeof ProjectFileTree>>();

const activeProjects = computed(() => state.projects);

// Never resolve a stale project link against another checkout with the same file path.
const unavailableProject = computed(() => {
  const requested = route.query.project;
  return requested !== undefined && !activeProjects.value.some(p => p.id === requested);
});

const currentProjectId = computed<string>({
  get() {
    if (unavailableProject.value)
      return '';
    if (store.activeProjectId && activeProjects.value.some(p => p.id === store.activeProjectId))
      return store.activeProjectId;
    return activeProjects.value[0]?.id ?? '';
  },
  set(id: string) {
    if (id && activeProjects.value.some(p => p.id === id)) {
      store.setActiveProject(id);
      void router.replace({ path: '/files', query: { project: id } });
    }
  },
});

const currentProject = computed(() =>
  activeProjects.value.find(p => p.id === currentProjectId.value) ?? null,
);

const treeState = computed(() =>
  currentProjectId.value ? store.ensureTreeState(currentProjectId.value) : null,
);

const activeTab = computed(() => store.activeTab?.projectId === currentProjectId.value ? store.activeTab : null);
const projectTabs = computed(() =>
  store.tabs.filter(t => t.projectId === currentProjectId.value),
);

// Per-tab ephemeral runtime state (loading, errors, binary metadata, save conflict)
const loadingTabs = reactive<Record<string, boolean>>({});
const errorTabs = reactive<Record<string, string | null>>({});
const binaryTabs = reactive<Record<string, BinaryFileMetadata | null>>({});
const conflicts = reactive<Record<string, TextFilePayload | null>>({});
const saving = ref(false);

// Project-level Git diff refs & summary
const diffRefs = ref<DiffRefsResponse | null>(null);
const diffSummary = ref<DiffSummaryResponse | null>(null);
const diffSummaryLoading = ref(false);

// Active tab diff & blame state
const activeDiff = ref<FileDiffResponse | null>(null);
const activeDiffLoading = ref(false);
const activeDiffError = ref<string | null>(null);

const blameOpen = ref(false);
const blameData = ref<BlameResponse | null>(null);
const blameLoading = ref(false);
const blameError = ref<string | null>(null);

// Dirty-tab close confirmation dialog
const pendingCloseTabId = ref<string | null>(null);
const pendingCloseTab = computed(() =>
  pendingCloseTabId.value ? store.tabs.find(t => t.tabId === pendingCloseTabId.value) ?? null : null,
);

const markdownModes: { label: string, value: FileViewMode }[] = [
  { label: '预览', value: 'preview' },
  { label: '源码', value: 'source' },
  { label: '分屏', value: 'split' },
];

const activeMarkdownMode = computed<FileViewMode>({
  get: () => activeTab.value?.fileMode ?? 'preview',
  set(mode) {
    if (activeTab.value)
      store.setFileMode(activeTab.value.tabId, mode);
  },
});

const activeDraft = computed<string>({
  get: () => activeTab.value?.draftContent ?? '',
  set(val) {
    if (activeTab.value)
      store.updateDraft(activeTab.value.tabId, val);
  },
});

const activeBinary = computed(() =>
  activeTab.value ? binaryTabs[activeTab.value.tabId] ?? null : null,
);

const activeConflict = computed(() =>
  activeTab.value ? conflicts[activeTab.value.tabId] ?? null : null,
);

const breadcrumbs = computed(() =>
  activeTab.value ? activeTab.value.path.split('/').filter(Boolean) : [],
);

// Abort controllers for race-free loading
let contentCtrl: AbortController | null = null;
let diffCtrl: AbortController | null = null;
let summaryCtrl: AbortController | null = null;
let blameCtrl: AbortController | null = null;

function formatBytes(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function loadProjectGitState(projectId: string) {
  if (!projectId) {
    diffRefs.value = null;
    diffSummary.value = null;
    return;
  }
  summaryCtrl?.abort();
  const ctrl = new AbortController();
  summaryCtrl = ctrl;
  diffSummaryLoading.value = true;
  const ts = store.ensureTreeState(projectId);

  try {
    const [refs, summary] = await Promise.all([
      fetchDiffRefs(projectId, ctrl.signal).catch(() => null),
      fetchDiffSummary(projectId, ts.diffTarget, ctrl.signal).catch(() => null),
    ]);
    if (ctrl.signal.aborted)
      return;
    diffRefs.value = refs;
    diffSummary.value = summary;
  }
  finally {
    if (!ctrl.signal.aborted)
      diffSummaryLoading.value = false;
  }
}

async function refreshDiffSummaryOnly(projectId: string) {
  if (!projectId)
    return;
  summaryCtrl?.abort();
  const ctrl = new AbortController();
  summaryCtrl = ctrl;
  diffSummaryLoading.value = true;
  const ts = store.ensureTreeState(projectId);
  try {
    const summary = await fetchDiffSummary(projectId, ts.diffTarget, ctrl.signal);
    if (!ctrl.signal.aborted)
      diffSummary.value = summary;
  }
  catch {}
  finally {
    if (!ctrl.signal.aborted)
      diffSummaryLoading.value = false;
  }
}

async function loadTabFile(tabId: string, forceReload = false) {
  const tab = store.tabs.find(t => t.tabId === tabId);
  if (!tab)
    return;
  if (!forceReload && (tab.baseContent !== null || binaryTabs[tabId]))
    return;

  contentCtrl?.abort();
  const ctrl = new AbortController();
  contentCtrl = ctrl;
  loadingTabs[tabId] = true;
  errorTabs[tabId] = null;

  try {
    const res = await fetchFileContent(tab.projectId, tab.path, ctrl.signal);
    if (ctrl.signal.aborted)
      return;
    if (res.isBinary) {
      binaryTabs[tabId] = res;
    }
    else {
      binaryTabs[tabId] = null;
      store.hydrateLoadedFile(tabId, res, forceReload);
    }
  }
  catch (err) {
    if (ctrl.signal.aborted)
      return;
    errorTabs[tabId] = err instanceof Error ? err.message : '读取文件失败';
  }
  finally {
    if (!ctrl.signal.aborted)
      loadingTabs[tabId] = false;
  }
}

async function loadActiveFileDiff() {
  const tab = activeTab.value;
  const ts = treeState.value;
  if (!tab || !ts || !tab.showChanges) {
    activeDiff.value = null;
    activeDiffError.value = null;
    return;
  }
  diffCtrl?.abort();
  const ctrl = new AbortController();
  diffCtrl = ctrl;
  activeDiffLoading.value = true;
  activeDiffError.value = null;

  try {
    const res = await fetchFileDiff(tab.projectId, tab.path, ts.diffTarget, ctrl.signal);
    if (!ctrl.signal.aborted)
      activeDiff.value = res;
  }
  catch (err) {
    if (!ctrl.signal.aborted)
      activeDiffError.value = err instanceof Error ? err.message : '获取文件差异失败';
  }
  finally {
    if (!ctrl.signal.aborted)
      activeDiffLoading.value = false;
  }
}

async function loadActiveBlame() {
  const tab = activeTab.value;
  if (!tab || !blameOpen.value) {
    blameData.value = null;
    blameError.value = null;
    return;
  }
  blameCtrl?.abort();
  const ctrl = new AbortController();
  blameCtrl = ctrl;
  blameLoading.value = true;
  blameError.value = null;

  try {
    const res = await fetchFileBlame(tab.projectId, tab.path, ctrl.signal);
    if (!ctrl.signal.aborted)
      blameData.value = res;
  }
  catch (err) {
    if (!ctrl.signal.aborted)
      blameError.value = err instanceof Error ? err.message : '读取 Git Blame 失败';
  }
  finally {
    if (!ctrl.signal.aborted)
      blameLoading.value = false;
  }
}

async function saveActiveTab(force = false) {
  const tab = activeTab.value;
  if (saving.value || !tab || tab.readonly || activeBinary.value || tab.draftContent === null)
    return;
  if (!tab.isDirty && !force)
    return;

  saving.value = true;
  try {
    const res = await saveFileContent(tab.projectId, {
      path: tab.path,
      content: tab.draftContent,
      expectedMtimeMs: force ? undefined : (tab.baseMtimeMs ?? undefined),
      eol: tab.eol,
      hasUtf8Bom: tab.hasUtf8Bom,
      force,
    });
    conflicts[tab.tabId] = null;
    store.markSaved(tab.tabId, tab.draftContent, res.mtimeMs);
    notify(`已保存 ${tab.path}`);
    void refreshDiffSummaryOnly(tab.projectId);
    if (tab.showChanges)
      void loadActiveFileDiff();
  }
  catch (err) {
    if (err instanceof SaveFileConflictError) {
      if (err.diskSnapshot)
        conflicts[tab.tabId] = err.diskSnapshot;
      notify('文件已被外部修改，请先核对冲突差异', 'error');
    }
    else {
      notify(err instanceof Error ? err.message : '保存失败', 'error');
    }
  }
  finally {
    saving.value = false;
  }
}

async function adoptDiskConflict() {
  const tab = activeTab.value;
  const snap = tab ? conflicts[tab.tabId] : null;
  if (!tab || !snap)
    return;
  if (!(await confirmAction('本地未保存的修改将被丢弃，改为显示磁盘上的最新内容。', '采用磁盘版本？', '丢弃本地修改', true)))
    return;
  store.hydrateLoadedFile(tab.tabId, snap, true);
  conflicts[tab.tabId] = null;
  notify('已采用磁盘最新版本');
}

function handleOpenFile(payload: { path: string, isPreview: boolean, showChanges?: boolean }) {
  if (!currentProjectId.value)
    return;
  const tab = store.openFile(currentProjectId.value, payload.path, {
    isPreview: payload.isPreview,
    showChanges: payload.showChanges,
  });
  void loadTabFile(tab.tabId);
}

function onOpenFileLink(href: string) {
  const target = activeTab.value ? resolveProjectPath(activeTab.value.path, href) : null;
  if (!target || !currentProjectId.value)
    return;
  handleOpenFile({ path: target, isPreview: true });
}

function requestCloseTab(tabId: string) {
  const tab = store.tabs.find(t => t.tabId === tabId);
  if (!tab)
    return;
  if (tab.isDirty) {
    pendingCloseTabId.value = tabId;
    return;
  }
  finalizeCloseTab(tabId);
}

function finalizeCloseTab(tabId: string) {
  delete loadingTabs[tabId];
  delete errorTabs[tabId];
  delete binaryTabs[tabId];
  delete conflicts[tabId];
  store.closeTab(tabId);
  pendingCloseTabId.value = null;
}

async function saveAndClosePending() {
  const id = pendingCloseTabId.value;
  if (!id)
    return;
  store.activeTabId = id;
  await saveActiveTab(false);
  const tab = store.tabs.find(t => t.tabId === id);
  if (tab && !tab.isDirty)
    finalizeCloseTab(id);
}

function toggleShowChanges() {
  if (!activeTab.value)
    return;
  activeTab.value.showChanges = !activeTab.value.showChanges;
}

function updateDiffTarget(next: DiffComparisonTarget) {
  if (!treeState.value || !currentProjectId.value)
    return;
  treeState.value.diffTarget = next;
  void refreshDiffSummaryOnly(currentProjectId.value);
  if (activeTab.value?.showChanges)
    void loadActiveFileDiff();
}

let restoreToken = 0;
let restoring = false;
let skipNextRestore = false;
function cancelScrollRestore() {
  restoreToken++;
  restoring = false;
}

async function revealLine(line: number) {
  const tab = activeTab.value;
  if (!tab)
    return;
  cancelScrollRestore();
  if (tab.showChanges)
    skipNextRestore = true;
  const markdownPreview = isMarkdownPath(tab.path) && tab.fileMode === 'preview';
  if (!markdownPreview) {
    tab.lineToReveal = line;
    tab.showChanges = false;
    return;
  }
  if (tab.showChanges) {
    tab.showChanges = false;
    await nextTick();
  }
  mdEditorRef.value?.revealLine(line);
}

async function copyActivePath() {
  if (!activeTab.value)
    return;
  try {
    await navigator.clipboard.writeText(activeTab.value.path);
    notify('相对路径已复制');
  }
  catch {
    notify('复制失败', 'error');
  }
}

// Route query sync (?project=...&file=...&diff=1)
watch(
  [() => route.query, activeProjects],
  ([query, list]) => {
    if (!list.length || unavailableProject.value)
      return;
    const qProject = typeof query.project === 'string' ? query.project : '';
    if (qProject && list.some(p => p.id === qProject)) {
      if (store.activeProjectId !== qProject)
        store.setActiveProject(qProject);
    }
    else if (!store.activeProjectId || !list.some(p => p.id === store.activeProjectId)) {
      store.setActiveProject(list[0].id);
    }
    const qFile = typeof query.file === 'string' ? query.file : '';
    if (qFile && currentProjectId.value) {
      const tab = store.openFile(currentProjectId.value, qFile, {
        isPreview: false,
        showChanges: query.diff === '1',
      });
      void loadTabFile(tab.tabId);
      // Consume one-shot query params cleanly
      void router.replace({ path: '/files', query: { project: currentProjectId.value } });
    }
  },
  { immediate: true },
);

watch(currentProjectId, (id) => {
  void loadProjectGitState(id);
}, { immediate: true });

watch(
  () => activeTab.value?.tabId,
  (tabId) => {
    if (tabId)
      void loadTabFile(tabId);
    if (activeTab.value?.showChanges)
      void loadActiveFileDiff();
    else
      activeDiff.value = null;
    if (blameOpen.value)
      void loadActiveBlame();
  },
  { immediate: true },
);

watch(
  () => activeTab.value?.showChanges,
  (show) => {
    if (show) {
      void loadActiveFileDiff();
    }
    else {
      activeDiff.value = null;
    }
  },
);

watch(
  () => viewportWidth.value < 1440 && (
    conflictSplit.value || (activeTab.value?.showChanges ? diffSplit.value : activeTab.value?.fileMode === 'split')
  ),
  (needsSpace) => {
    if (needsSpace)
      sidebarCollapsed.value = true;
  },
  { immediate: true },
);

function showsPreview(tab: ProjectFileTab, mode = tab.fileMode) {
  return isMarkdownPath(tab.path) && mode === 'preview';
}

// Editors fill in their content asynchronously and may reset the offset, so keep applying it
// until it holds for a few frames, the user takes over, or the deadline passes. The preview
// restores by document position because CodeMirror re-measures line heights after scrolling.
function restoreScroll(tab: ProjectFileTab) {
  const token = ++restoreToken;
  restoring = false;
  const preview = showsPreview(tab);
  const split = tab.fileMode === 'split';
  const target = preview ? tab.previewAnchor : split ? tab.splitSourceTop : tab.sourceScrollTop;
  const renderedTop = split ? tab.splitRenderedTop : 0;
  if ((!target && !renderedTop) || tab.lineToReveal != null)
    return;
  restoring = true;
  const deadline = performance.now() + 1500;
  let stable = 0;
  const step = () => {
    if (token !== restoreToken)
      return;
    if (stable >= 3 || performance.now() > deadline) {
      restoring = false;
      return;
    }
    if (preview) {
      const md = mdEditorRef.value;
      const doc = md?.getView()?.state.doc;
      if (md && doc?.length) {
        const goal = doc.lineAt(Math.min(target, doc.length)).from;
        stable = md.topPosition() === goal ? stable + 1 : 0;
        if (!stable)
          md.scrollToPosition(goal);
      }
    }
    else {
      const scroller = codeEditorRef.value?.scrollElement();
      const rendered = splitRenderedRef.value;
      const leftReady = scroller && Math.abs(scroller.scrollTop - target) < 1;
      const rightReady = !split || (rendered && Math.abs(rendered.scrollTop - renderedTop) < 1);
      stable = leftReady && rightReady ? stable + 1 : 0;
      if (scroller && !leftReady)
        scroller.scrollTop = target;
      if (rendered && !rightReady)
        rendered.scrollTop = renderedTop;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function rememberScroll(
  tab: ProjectFileTab | null | undefined,
  mode?: FileViewMode,
  wasShowingChanges = tab?.showChanges,
) {
  if (!tab || wasShowingChanges)
    return;
  if (showsPreview(tab, mode)) {
    const anchor = mdEditorRef.value?.topPosition();
    if (anchor !== undefined)
      tab.previewAnchor = anchor;
    return;
  }
  const scroller = codeEditorRef.value?.scrollElement();
  if ((mode ?? tab.fileMode) === 'split') {
    if (scroller)
      tab.splitSourceTop = scroller.scrollTop;
    if (splitRenderedRef.value)
      tab.splitRenderedTop = splitRenderedRef.value.scrollTop;
  }
  else if (scroller) {
    tab.sourceScrollTop = scroller.scrollTop;
  }
}

// Runs before the DOM swaps editors, so the refs still point at what the user was looking at.
watch(
  () => [activeTab.value?.tabId, activeTab.value?.fileMode, activeTab.value?.showChanges] as const,
  ([, , showChanges], [prevId, prevMode, prevShowChanges]) => {
    cancelScrollRestore();
    if (!prevShowChanges)
      rememberScroll(store.tabs.find(t => t.tabId === prevId), prevMode, prevShowChanges);
    const tab = activeTab.value;
    if (skipNextRestore) {
      skipNextRestore = false;
      return;
    }
    if (tab && !showChanges)
      void nextTick(() => restoreScroll(tab));
  },
);

onMounted(() => {
  if (activeTab.value && !activeTab.value.showChanges)
    restoreScroll(activeTab.value);
});

watch(blameOpen, (open) => {
  if (open)
    void loadActiveBlame();
  else
    blameData.value = null;
});

// While a dialog is open these still swallow the browser's save, close-tab and print defaults.
onKeyStroke(['s', 'S'], (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.defaultPrevented || !activeTab.value)
    return;
  e.preventDefault();
  if (!modalOpen())
    void saveActiveTab(false);
});

onKeyStroke(['w', 'W'], (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || !activeTab.value)
    return;
  e.preventDefault();
  if (!modalOpen())
    requestCloseTab(activeTab.value.tabId);
});

onKeyStroke(['p', 'P'], async (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey)
    return;
  e.preventDefault();
  if (modalOpen())
    return;
  fileTreeHidden.value = false;
  await nextTick();
  treeRef.value?.focusSearch();
});

onBeforeUnmount(() => {
  if (!restoring)
    rememberScroll(activeTab.value);
  cancelScrollRestore();
  contentCtrl?.abort();
  diffCtrl?.abort();
  summaryCtrl?.abort();
  blameCtrl?.abort();
});
</script>

<template>
  <section class="desktop-page files-page" aria-label="项目文件">
    <div v-if="unavailableProject" class="files-empty">
      <FolderOpen :size="36" class="empty-icon" />
      <h2>项目不可用</h2>
      <p class="muted">
        链接中的项目不存在或已移除。请在项目管理中重新选择或恢复项目。
      </p>
      <Button variant="solid" @click="router.push('/projects')">
        前往项目管理
      </Button>
    </div>
    <div v-else-if="!activeProjects.length" class="files-empty">
      <FolderOpen :size="36" class="empty-icon" />
      <h2>尚未添加本地项目仓库</h2>
      <p class="muted">
        请先在「项目管理」中导入本地 Git 仓库，随后即可在此浏览文件树、在线编辑代码与 Markdown 文档并对比 Git 差异。
      </p>
      <Button variant="solid" @click="router.push('/projects')">
        前往项目管理
      </Button>
    </div>

    <div v-else class="files-body">
      <!-- Center Content Area (Tabs + Toolbar + Editor/Markdown/Diff) -->
      <div class="editor-column" :class="{ idle: !activeTab && !fileTreeHidden }">
        <EditorTabBar
          :tabs="projectTabs"
          :active-tab-id="activeTab?.tabId ?? null"
          @select="store.activeTabId = $event"
          @pin="store.pinTab($event)"
          @close="requestCloseTab($event)"
        />

        <!-- Active File Breadcrumb & Action Bar -->
        <div v-if="activeTab" class="editor-action-bar">
          <div class="breadcrumbs" :title="activeTab.path">
            <template v-for="(seg, idx) in breadcrumbs" :key="`${seg}-${idx}`">
              <span v-if="idx > 0" class="crumb-sep">/</span>
              <span :class="{ 'crumb-leaf': idx === breadcrumbs.length - 1 }">{{ seg }}</span>
            </template>
            <span v-if="activeTab.readonly" class="meta-pill">
              <Lock :size="11" />只读
            </span>
            <span v-if="!activeBinary && activeTab.baseContent !== null" class="meta-pill">
              {{ activeTab.eol.toUpperCase() }}{{ activeTab.hasUtf8Bom ? ' · BOM' : '' }}
            </span>
          </div>

          <div class="bar-controls">
            <SegmentedControl
              v-if="isMarkdownPath(activeTab.path) && !activeTab.showChanges && !activeBinary"
              v-model="activeMarkdownMode"
              :options="markdownModes"
              aria-label="Markdown 视图模式"
            />

            <Button
              variant="ghost"
              size="sm"
              :aria-pressed="activeTab.showChanges"
              aria-label="显示变更"
              title="切换 Git 差异视图"
              @click="toggleShowChanges"
            >
              <GitCompareArrows :size="14" /><span class="change-label">显示变更</span>
            </Button>

            <Button
              v-if="!activeBinary"
              variant="ghost"
              size="sm"
              :aria-pressed="blameOpen"
              title="查看 Git Blame 归属"
              @click="blameOpen = !blameOpen"
            >
              <History :size="14" />Blame
            </Button>

            <Button
              v-if="!activeBinary && !activeTab.readonly"
              :variant="activeTab.isDirty ? 'solid' : 'outline'"
              size="sm"
              :disabled="!activeTab.isDirty || saving"
              title="保存更改 (Ctrl/Cmd+S)"
              @click="saveActiveTab(false)"
            >
              <Save :size="13" />{{ saving ? '保存中…' : '保存' }}
            </Button>

            <Button variant="ghost" uniform size="sm" title="复制相对路径" @click="copyActivePath">
              <Copy :size="13" />
            </Button>

            <Button
              v-if="fileTreeHidden"
              variant="ghost" uniform
              size="sm"
              title="展开文件树 (Ctrl/Cmd+B)"
              @click="fileTreeHidden = false"
            >
              <PanelRight :size="14" />
            </Button>
          </div>
        </div>

        <!-- Conflict Review Banner on 409 External Modification -->
        <ConflictReviewBanner
          v-if="activeTab && activeConflict && activeTab.draftContent !== null"
          :filename="activeTab.path"
          :local-content="activeTab.draftContent"
          :disk-snapshot="activeConflict"
          :saving="saving"
          @split-change="conflictSplit = $event"
          @adopt-disk="adoptDiskConflict"
          @overwrite-disk="saveActiveTab(true)"
          @dismiss="conflicts[activeTab.tabId] = null"
        />

        <!-- Diff Comparison Target Bar -->
        <DiffComparisonBar
          v-if="activeTab?.showChanges && treeState"
          :target="treeState.diffTarget"
          :refs-data="diffRefs"
          :loading="activeDiffLoading"
          @update:target="updateDiffTarget"
          @refresh="loadActiveFileDiff"
        />

        <!-- Main Viewer / Editor Surface -->
        <div
          class="editor-stage"
          @wheel.passive="cancelScrollRestore"
          @pointerdown="cancelScrollRestore"
          @keydown="cancelScrollRestore"
        >
          <!-- No file selected -->
          <div v-if="!activeTab" class="files-empty">
            <FolderOpen :size="32" class="empty-icon" />
            <h3>{{ currentProject?.name || '项目文件' }}</h3>
            <p class="muted">
              从文件树中选择文件即可查看、编辑或对比 Git 变更；按 <code>Ctrl/Cmd+B</code> 可随时折叠或展开文件树。
            </p>
            <Button v-if="fileTreeHidden" variant="outline" size="sm" @click="fileTreeHidden = false">
              <PanelRight :size="14" />展开文件树
            </Button>
          </div>

          <!-- Loading -->
          <div v-else-if="loadingTabs[activeTab.tabId]" class="files-empty">
            <RefreshCw :size="20" class="spin muted" />
            <p class="muted">
              正在读取 {{ activeTab.path }}…
            </p>
          </div>

          <!-- Load Error -->
          <div v-else-if="errorTabs[activeTab.tabId]" class="files-empty">
            <FileWarning :size="28" class="empty-icon" />
            <p>{{ errorTabs[activeTab.tabId] }}</p>
            <Button variant="outline" size="sm" @click="loadTabFile(activeTab.tabId, true)">
              重新加载
            </Button>
          </div>

          <!-- Git Diff View -->
          <template v-else-if="activeTab.showChanges">
            <div v-if="activeDiffLoading" class="files-empty">
              <RefreshCw :size="20" class="spin muted" />
              <p class="muted">
                正在计算 Git 差异…
              </p>
            </div>
            <div v-else-if="activeDiffError" class="files-empty">
              <p>{{ activeDiffError }}</p>
              <Button variant="outline" size="sm" @click="loadActiveFileDiff">
                重试
              </Button>
            </div>
            <div v-else-if="activeDiff?.isBinary" class="files-empty">
              <FileWarning :size="28" class="empty-icon" />
              <p class="muted">
                二进制文件暂不支持文本差异对比。
              </p>
            </div>
            <div v-else-if="activeDiff?.diffTooLarge" class="files-empty">
              <FileWarning :size="28" class="empty-icon" />
              <p class="muted">
                该文件差异超过体积上限，已跳过逐行对比。
              </p>
            </div>
            <div v-else-if="!activeDiff || activeDiff.changeKind === 'unchanged'" class="files-empty">
              <p class="muted">
                当前对比范围内，{{ activeTab.path }} 没有文本差异。
              </p>
              <Button variant="outline" size="sm" @click="activeTab.showChanges = false">
                返回文件视图
              </Button>
            </div>
            <FileDiffViewer
              v-else
              :old-content="activeDiff.oldContent"
              :new-content="activeDiff.newContent"
              :filename="activeTab.path"
              disable-file-header
              @split-change="diffSplit = $event"
            />
          </template>

          <!-- Binary / Image View -->
          <div v-else-if="activeBinary" class="binary-stage">
            <div v-if="isImagePath(activeTab.path)" class="image-preview-card">
              <img
                :src="rawFileUrl(activeTab.projectId, activeTab.path)"
                :alt="activeTab.path"
                class="image-preview-img"
              >
              <p class="muted binary-meta">
                {{ activeBinary.mimeType }} · {{ formatBytes(activeBinary.sizeBytes) }}
              </p>
            </div>
            <div v-else class="files-empty">
              <FileWarning :size="30" class="empty-icon" />
              <h3>二进制文件</h3>
              <p class="muted">
                {{ activeBinary.mimeType }} · {{ formatBytes(activeBinary.sizeBytes) }}
              </p>
              <p class="muted">
                不支持在文本编辑器中打开二进制内容。
              </p>
            </div>
          </div>

          <!-- Markdown View (Preview / Source / Split) -->
          <template v-else-if="isMarkdownPath(activeTab.path)">
            <LiveMarkdownEditor
              v-if="activeTab.fileMode === 'preview'"
              ref="mdEditorRef"
              v-model="activeDraft"
              preset="full"
              :read-only="activeTab.readonly"
              :project-id="activeTab.projectId"
              :current-file-path="activeTab.path"
              :aria-label="`编辑 ${activeTab.path}`"
              @save="saveActiveTab(false)"
              @open-file-link="onOpenFileLink"
            />
            <CodeFileEditor
              v-else-if="activeTab.fileMode === 'source'"
              ref="codeEditorRef"
              v-model:content="activeDraft"
              :filename="activeTab.path"
              :readonly="activeTab.readonly"
              :line-to-reveal="activeTab.lineToReveal"
              @save="saveActiveTab(false)"
              @line-revealed="activeTab.lineToReveal = null"
            />
            <div v-else :key="activeTab.tabId" class="md-split-stage">
              <div class="md-split-pane md-split-left">
                <CodeFileEditor
                  ref="codeEditorRef"
                  v-model:content="activeDraft"
                  :filename="activeTab.path"
                  :readonly="activeTab.readonly"
                  :line-to-reveal="activeTab.lineToReveal"
                  @save="saveActiveTab(false)"
                  @line-revealed="activeTab.lineToReveal = null"
                />
              </div>
              <div ref="splitRenderedRef" class="md-split-pane md-split-right scrollbar-on-hover">
                <MarkdownReadonlyView
                  :content="activeDraft"
                  variant="full"
                  :project-id="activeTab.projectId"
                  :current-file-path="activeTab.path"
                  @open-file-link="onOpenFileLink"
                />
              </div>
            </div>
          </template>

          <!-- Standard Code / Text File View -->
          <CodeFileEditor
            v-else
            ref="codeEditorRef"
            v-model:content="activeDraft"
            :filename="activeTab.path"
            :readonly="activeTab.readonly"
            :line-to-reveal="activeTab.lineToReveal"
            @save="saveActiveTab(false)"
            @line-revealed="activeTab.lineToReveal = null"
          />
        </div>

        <!-- Optional Git Blame Strip -->
        <GitBlameOverlay
          v-if="blameOpen && activeTab && !activeBinary"
          :data="blameData"
          :loading="blameLoading"
          :error="blameError"
          @reveal-line="revealLine"
          @retry="loadActiveBlame"
          @close="blameOpen = false"
        />
      </div>

      <!-- Right-side Project File Tree (per confirmed Q6 layout) -->
      <ProjectFileTree
        v-if="!fileTreeHidden && treeState"
        ref="treeRef"
        v-model:project-id="currentProjectId"
        v-model:show-changed-section="treeState.showChangedSection"
        v-model:hide-generated-files="treeState.hideGeneratedFiles"
        :projects="activeProjects"
        :active-path="activeTab?.path ?? null"
        :diff-summary="diffSummary"
        :diff-loading="diffSummaryLoading"
        @open-file="handleOpenFile"
        @refresh="loadProjectGitState(currentProjectId)"
      />
    </div>

    <!-- Unsaved changes confirmation dialog when closing a dirty tab -->
    <Dialog :open="!!pendingCloseTab" @update:open="val => { if (!val) pendingCloseTabId = null }">
      <DialogContent class="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>尚未保存更改</DialogTitle>
          <DialogDescription>
            文件「{{ pendingCloseTab?.path }}」有未保存的编辑内容。关闭标签页前是否保存？
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" @click="pendingCloseTabId = null">
            取消
          </Button>
          <Button variant="outline" @click="pendingCloseTab && finalizeCloseTab(pendingCloseTab.tabId)">
            不保存并关闭
          </Button>
          <Button variant="solid" :disabled="saving" @click="saveAndClosePending">
            保存并关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>

<style scoped>
.files-page {
  container: files / inline-size;
  height: calc(100dvh - var(--height-toolbar));
  min-width: 0;
  overflow: hidden;
}
.files-body {
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}
.editor-column {
  container: editor / inline-size;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  background: var(--color-surface);
}
.editor-action-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 36px;
  padding: 4px 12px;
  border-bottom: var(--hairline) solid var(--color-border);
  background: var(--color-surface);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.breadcrumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.breadcrumbs > span {
  overflow-wrap: anywhere;
}
.crumb-sep {
  color: var(--color-text-tertiary);
}
.crumb-leaf {
  color: var(--color-text);
  font-weight: 500;
}
.meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 6px;
  padding: 1px 6px;
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--color-text-tertiary);
  background: var(--color-surface-tertiary);
  border-radius: var(--radius-xs);
}
.bar-controls {
  display: flex;
  max-width: 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.editor-stage {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 240px;
  min-width: 0;
  overflow: hidden;
}
.md-split-stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  flex: 1;
  min-height: 0;
  min-width: 0;
}
.md-split-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}
.md-split-left {
  border-right: var(--hairline) solid var(--color-border);
}
.binary-stage {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: 24px;
  overflow: auto;
}
.image-preview-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  max-width: 100%;
}
.image-preview-img {
  max-width: min(100%, 880px);
  max-height: 68vh;
  object-fit: contain;
  border-radius: var(--radius-lg);
  border: var(--hairline) solid var(--color-border);
  background: repeating-conic-gradient(
      var(--color-surface-tertiary) 0% 25%,
      var(--color-surface) 0% 50%
    )
    50% / 16px 16px;
}
.binary-meta {
  font-size: var(--text-xs);
}
.files-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex: 1;
  padding: 36px 24px;
  text-align: center;
  max-width: 480px;
  margin-inline: auto;
}
.empty-icon {
  color: var(--color-text-tertiary);
}
.spin {
  animation: ws-spin 0.9s linear infinite;
}
@keyframes ws-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Use the actual canvas width, including resizable navigation, rather than the window. */
@container files (width < 680px) {
  .files-body {
    flex-direction: column;
    overflow-y: auto;
  }
  .editor-column {
    min-height: 380px;
  }
  /* Stack review panels at their intrinsic height. Only the outer canvas scrolls. */
  .editor-column:has(.blame-panel, .conflict-banner) {
    flex: 1 0 auto;
  }
  .editor-column:has(.blame-panel, .conflict-banner) .editor-stage {
    flex-basis: 300px;
  }
  .editor-column.idle {
    display: none;
  }
  .files-body > .file-tree-pane {
    width: 100% !important;
    max-width: none;
    height: clamp(260px, 36dvh, 320px);
    border-left: 0;
    border-top: var(--hairline) solid var(--color-border);
  }
  .editor-column.idle + .file-tree-pane {
    height: 100%;
  }
  .files-body :deep(.tree-resize-handle) {
    display: none;
  }
}
@container editor (width < 520px) {
  .editor-action-bar {
    gap: 4px;
    padding-inline: 8px;
  }
  .bar-controls {
    gap: 2px;
  }
  .md-split-stage {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }
  .md-split-left {
    border-right: 0;
    border-bottom: var(--hairline) solid var(--color-border);
  }
}
@container editor (width < 425px) {
  .change-label {
    display: none;
  }
}
</style>
