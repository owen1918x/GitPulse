import type { DiffComparisonTarget } from '@gitpulse/shared';
import { useStorage } from '@vueuse/core';
import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';

export type FileViewMode = 'preview' | 'source' | 'split';

export interface ProjectFileTab {
  tabId: string
  projectId: string
  path: string
  isPreview: boolean
  isDirty: boolean
  draftContent: string | null
  baseContent: string | null
  baseMtimeMs: number | null
  hasUtf8Bom: boolean
  eol: 'lf' | 'crlf'
  readonly: boolean
  fileMode: FileViewMode
  showChanges: boolean
  /** Document offset of the first line visible in the Live-Markdown preview. */
  previewAnchor: number
  sourceScrollTop: number
  splitSourceTop: number
  splitRenderedTop: number
  lineToReveal: number | null
}

export interface ProjectTreeUiState {
  expandedPaths: string[]
  searchQuery: string
  showChangedSection: boolean
  hideGeneratedFiles: boolean
  diffTarget: DiffComparisonTarget
}

export function isMarkdownPath(filePath: string): boolean {
  return /\.(?:md|mdx|markdown)$/i.test(filePath);
}

export function isImagePath(filePath: string): boolean {
  return /\.(?:png|jpe?g|gif|webp|bmp|ico|svg)$/i.test(filePath);
}

export function ancestorDirs(filePath: string): string[] {
  const parts = filePath.split('/').filter(Boolean);
  const dirs: string[] = [];
  for (let i = 0; i < parts.length - 1; i++)
    dirs.push(parts.slice(0, i + 1).join('/'));
  return dirs;
}

export const useProjectFilesStore = defineStore('projectFiles', () => {
  const activeProjectId = useStorage('gp-files-project', '');
  const savedModes = useStorage<Record<string, FileViewMode>>('gp-file-preview-modes', { markdown: 'preview' });
  const tabs = ref<ProjectFileTab[]>([]);
  const activeTabId = ref<string | null>(null);
  const treeStates = reactive<Record<string, ProjectTreeUiState>>({});
  // Electron quits silently when beforeunload is cancelled; its close only hides the window.
  if (!window.gitpulseDesktop) {
    window.addEventListener('beforeunload', (event) => {
      if (tabs.value.some(t => t.isDirty))
        event.preventDefault();
    });
  }

  const activeTab = computed(() =>
    tabs.value.find(t => t.tabId === activeTabId.value) ?? null,
  );

  const projectTabs = computed(() =>
    tabs.value.filter(t => t.projectId === activeProjectId.value),
  );

  function ensureTreeState(projectId: string): ProjectTreeUiState {
    if (!treeStates[projectId]) {
      treeStates[projectId] = {
        expandedPaths: [],
        searchQuery: '',
        showChangedSection: true,
        hideGeneratedFiles: true,
        diffTarget: { source: 'uncommitted' },
      };
    }
    return treeStates[projectId];
  }

  function setActiveProject(projectId: string) {
    activeProjectId.value = projectId;
    ensureTreeState(projectId);
    const existing = tabs.value.find(t => t.projectId === projectId);
    if (!activeTab.value || activeTab.value.projectId !== projectId)
      activeTabId.value = existing?.tabId ?? null;
  }

  function openFile(
    projectId: string,
    path: string,
    opts: { isPreview?: boolean, showChanges?: boolean, line?: number } = {},
  ) {
    const cleanPath = path.replace(/^\/+/, '');
    const tabId = `${projectId}:${cleanPath}`;
    activeProjectId.value = projectId;

    // Reveal ancestors in tree state
    const ts = ensureTreeState(projectId);
    for (const dir of ancestorDirs(cleanPath)) {
      if (!ts.expandedPaths.includes(dir))
        ts.expandedPaths.push(dir);
    }

    const existing = tabs.value.find(t => t.tabId === tabId);
    if (existing) {
      if (opts.isPreview === false)
        existing.isPreview = false;
      if (opts.showChanges !== undefined)
        existing.showChanges = opts.showChanges;
      if (opts.line)
        existing.lineToReveal = opts.line;
      activeTabId.value = tabId;
      return existing;
    }

    const nextTab: ProjectFileTab = {
      tabId,
      projectId,
      path: cleanPath,
      isPreview: opts.isPreview ?? true,
      isDirty: false,
      draftContent: null,
      baseContent: null,
      baseMtimeMs: null,
      hasUtf8Bom: false,
      eol: 'lf',
      readonly: false,
      fileMode: isMarkdownPath(cleanPath) ? (savedModes.value.markdown ?? 'preview') : 'source',
      showChanges: opts.showChanges ?? false,
      previewAnchor: 0,
      sourceScrollTop: 0,
      splitSourceTop: 0,
      splitRenderedTop: 0,
      lineToReveal: opts.line ?? null,
    };

    if (nextTab.isPreview) {
      const previewIdx = tabs.value.findIndex(
        t => t.projectId === projectId && t.isPreview && !t.isDirty,
      );
      if (previewIdx >= 0) {
        tabs.value.splice(previewIdx, 1, nextTab);
        activeTabId.value = tabId;
        return nextTab;
      }
    }

    tabs.value.push(nextTab);
    activeTabId.value = tabId;
    return nextTab;
  }

  function pinTab(tabId: string) {
    const tab = tabs.value.find(t => t.tabId === tabId);
    if (tab)
      tab.isPreview = false;
  }

  function closeTab(tabId: string) {
    const idx = tabs.value.findIndex(t => t.tabId === tabId);
    if (idx < 0)
      return;
    const removed = tabs.value[idx];
    tabs.value.splice(idx, 1);
    if (activeTabId.value === tabId) {
      const sameProject = tabs.value.filter(t => t.projectId === removed.projectId);
      const next = sameProject[Math.min(idx, sameProject.length - 1)] ?? sameProject[0] ?? null;
      activeTabId.value = next?.tabId ?? null;
    }
  }

  function setFileMode(tabId: string, mode: FileViewMode) {
    const tab = tabs.value.find(t => t.tabId === tabId);
    if (!tab)
      return;
    tab.fileMode = mode;
    if (isMarkdownPath(tab.path))
      savedModes.value = { ...savedModes.value, markdown: mode };
  }

  function hydrateLoadedFile(
    tabId: string,
    payload: { content: string, mtimeMs: number, hasUtf8Bom: boolean, eol: 'lf' | 'crlf', readonly: boolean },
    forceOverwrite = false,
  ) {
    const tab = tabs.value.find(t => t.tabId === tabId);
    if (!tab)
      return;
    tab.baseContent = payload.content;
    tab.baseMtimeMs = payload.mtimeMs;
    tab.hasUtf8Bom = payload.hasUtf8Bom;
    tab.eol = payload.eol;
    tab.readonly = payload.readonly;
    if (forceOverwrite || tab.draftContent === null || !tab.isDirty) {
      tab.draftContent = payload.content;
      tab.isDirty = false;
    }
  }

  function updateDraft(tabId: string, content: string) {
    const tab = tabs.value.find(t => t.tabId === tabId);
    if (!tab || tab.readonly)
      return;
    tab.draftContent = content;
    tab.isDirty = tab.baseContent !== null ? content !== tab.baseContent : true;
    if (tab.isDirty)
      tab.isPreview = false;
  }

  function markSaved(tabId: string, content: string, mtimeMs: number) {
    const tab = tabs.value.find(t => t.tabId === tabId);
    if (!tab)
      return;
    tab.baseContent = content;
    tab.draftContent = content;
    tab.baseMtimeMs = mtimeMs;
    tab.isDirty = false;
  }

  return {
    activeProjectId,
    tabs,
    projectTabs,
    activeTabId,
    activeTab,
    treeStates,
    ensureTreeState,
    setActiveProject,
    openFile,
    pinTab,
    closeTab,
    setFileMode,
    hydrateLoadedFile,
    updateDraft,
    markSaved,
  };
});
