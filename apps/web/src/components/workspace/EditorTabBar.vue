<script setup lang="ts">
import type { WorkspaceTab } from '@/stores/workspaceEditor';
import { FileCode2, FileText, GitCompareArrows, X } from 'lucide-vue-next';
import { computed, nextTick } from 'vue';
import { isMarkdownPath } from '@/stores/workspaceEditor';

const props = defineProps<{
  tabs: WorkspaceTab[]
  activeTabId: string | null
}>();

const emit = defineEmits<{
  select: [tabId: string]
  pin: [tabId: string]
  close: [tabId: string]
}>();

function basename(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx >= 0 ? filePath.slice(idx + 1) : filePath;
}

function parentDir(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  if (idx < 0)
    return '';
  const dir = filePath.slice(0, idx);
  const parts = dir.split('/');
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : dir;
}

function onKeydown(event: KeyboardEvent, index: number) {
  const tab = props.tabs[index];
  if (event.key === 'Delete') {
    event.preventDefault();
    emit('close', tab.tabId);
    return;
  }
  const last = props.tabs.length - 1;
  const moves: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last };
  const next = moves[event.key];
  if (next === undefined)
    return;
  event.preventDefault();
  const target = props.tabs[Math.min(last, Math.max(0, next))];
  emit('select', target.tabId);
  const bar = (event.currentTarget as HTMLElement).parentElement;
  void nextTick(() => bar?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus());
}

const duplicateNames = computed(() => {
  const counts = new Map<string, number>();
  for (const tab of props.tabs) {
    const name = basename(tab.path);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([name]) => name));
});
</script>

<template>
  <div v-if="tabs.length" class="editor-tab-bar scrollbar-on-hover" role="tablist" aria-label="已打开的文件">
    <div
      v-for="(tab, index) in tabs"
      :key="tab.tabId"
      role="tab"
      :aria-selected="tab.tabId === activeTabId"
      :tabindex="tab.tabId === activeTabId ? 0 : -1"
      :title="tab.path"
      class="editor-tab"
      :class="{
        active: tab.tabId === activeTabId,
        preview: tab.isPreview,
        dirty: tab.isDirty,
      }"
      @click="emit('select', tab.tabId)"
      @dblclick="emit('pin', tab.tabId)"
      @auxclick.middle.prevent="emit('close', tab.tabId)"
      @keydown="onKeydown($event, index)"
    >
      <GitCompareArrows v-if="tab.showChanges" :size="13" class="tab-icon diff-icon" />
      <FileText v-else-if="isMarkdownPath(tab.path)" :size="13" class="tab-icon" />
      <FileCode2 v-else :size="13" class="tab-icon" />

      <span class="tab-name">{{ basename(tab.path) }}</span>
      <span v-if="duplicateNames.has(basename(tab.path)) && parentDir(tab.path)" class="tab-dir">
        {{ parentDir(tab.path) }}
      </span>

      <span v-if="tab.isDirty" class="dirty-dot" title="未保存更改" aria-label="未保存" />
      <button
        type="button"
        class="tab-close"
        tabindex="-1"
        :aria-label="`关闭 ${basename(tab.path)}`"
        @click.stop="emit('close', tab.tabId)"
      >
        <X :size="12" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.editor-tab-bar {
  display: flex;
  align-items: stretch;
  height: 36px;
  min-height: 36px;
  background: var(--color-surface-secondary);
  border-bottom: var(--border-hairline-width) solid var(--color-border);
  overflow-x: auto;
  overflow-y: hidden;
  flex-shrink: 0;
}
.editor-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px 0 11px;
  max-width: 240px;
  flex-shrink: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--font-ui-weight);
  border-right: var(--border-hairline-width) solid var(--color-border-subtle);
  cursor: var(--cursor-interaction);
  user-select: none;
  transition:
    background var(--transition-duration-basic) var(--cubic-enter),
    color var(--transition-duration-basic) var(--cubic-enter);
}
.editor-tab:hover {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text);
}
.editor-tab.active {
  background: var(--color-surface);
  color: var(--color-text);
}
.editor-tab.active::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  bottom: -1px;
  height: 1px;
  background: var(--color-surface);
}
.editor-tab.preview .tab-name {
  font-style: italic;
}
.tab-icon {
  flex-shrink: 0;
  opacity: 0.72;
}
.tab-icon.diff-icon {
  color: var(--color-text-info);
  opacity: 1;
}
.tab-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tab-dir {
  font-size: 11px;
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 90px;
}
.dirty-dot {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-full);
  background: var(--color-text-info);
  flex-shrink: 0;
}
.tab-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  min-height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  opacity: 0;
  flex-shrink: 0;
}
.editor-tab:hover .tab-close,
.editor-tab.active .tab-close,
.tab-close:focus-visible {
  opacity: 1;
}
.tab-close:hover {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text);
}
</style>
