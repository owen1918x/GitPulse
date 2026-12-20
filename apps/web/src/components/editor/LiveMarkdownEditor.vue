<script setup lang="ts">
import type { FrontmatterEntry } from './codemirror/frontmatter';
import type { MermaidPortalHost } from './codemirror/mermaid-extension';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { FolderGit2 } from 'lucide-vue-next';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { resolveImageSrc } from '@/api/projectFiles';
import { createLiveMarkdownExtensions, markdownPresentation, presentation, readOnlyCompartment, readOnlyExtension } from './codemirror';
import { frontmatterField } from './codemirror/state-fields';
import FrontmatterBar from './FrontmatterBar.vue';
import MermaidDiagramBlock from './MermaidDiagramBlock.vue';

export interface MentionProjectOption {
  value: string
  label: string
}

const props = withDefaults(defineProps<{
  source?: boolean
  preset?: 'full' | 'compact'
  readOnly?: boolean
  placeholder?: string
  ariaLabel?: string
  contentId?: string
  maxLength?: number
  submitOnEnter?: boolean
  projectId?: string
  currentFilePath?: string
  projects?: MentionProjectOption[]
}>(), {
  preset: 'full',
  readOnly: false,
  submitOnEnter: false,
});

const emit = defineEmits<{
  save: []
  cancel: []
  openFileLink: [href: string]
  selectProject: [projectId: string]
}>();

const model = defineModel<string>({ required: true });

const hostRef = ref<HTMLElement>();
const viewRef = ref<EditorView>();
const frontmatter = ref<FrontmatterEntry[]>([]);
const mermaidPortals = ref<MermaidPortalHost[]>([]);
const mentionQuery = ref<string | null>(null);
const mentionCoords = ref<{ left: number, bottom: number } | null>(null);
const mentionIndex = ref(0);

const filteredProjects = computed(() => {
  if (mentionQuery.value === null || !props.projects?.length)
    return [];
  const q = mentionQuery.value.trim().toLowerCase();
  const list = props.projects.filter(p => p.value && (!q || p.label.toLowerCase().includes(q)));
  return list.slice(0, 8);
});

watch(filteredProjects, (items) => {
  if (mentionIndex.value >= items.length)
    mentionIndex.value = 0;
});

function registerMermaidHost(portal: MermaidPortalHost) {
  mermaidPortals.value = [...mermaidPortals.value.filter(p => p.host !== portal.host), portal];
  return () => {
    mermaidPortals.value = mermaidPortals.value.filter(p => p.host !== portal.host);
  };
}

function editMermaidSource(portal: MermaidPortalHost) {
  const view = viewRef.value;
  if (!view)
    return;
  const target = Math.min(view.state.doc.length, portal.from + 1);
  view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
  view.focus();
}

function pickMention(item: MentionProjectOption) {
  const view = viewRef.value;
  if (view && mentionQuery.value !== null) {
    const head = view.state.selection.main.head;
    const removeLen = mentionQuery.value.length + 1; // `@` + query
    const from = Math.max(0, head - removeLen);
    view.dispatch({ changes: { from, to: head, insert: '' } });
    view.focus();
  }
  mentionQuery.value = null;
  mentionCoords.value = null;
  emit('selectProject', item.value);
}

function onWrapperKeydown(event: KeyboardEvent) {
  if (mentionQuery.value === null || !filteredProjects.value.length)
    return;
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
    return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    event.stopPropagation();
    mentionIndex.value = (mentionIndex.value + 1) % filteredProjects.value.length;
  }
  else if (event.key === 'ArrowUp') {
    event.preventDefault();
    event.stopPropagation();
    mentionIndex.value = (mentionIndex.value - 1 + filteredProjects.value.length) % filteredProjects.value.length;
  }
  else if (event.key === 'Enter' || event.key === 'Tab') {
    event.preventDefault();
    event.stopPropagation();
    pickMention(filteredProjects.value[mentionIndex.value]);
  }
  else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    mentionQuery.value = null;
    mentionCoords.value = null;
  }
}

function syncFrontmatter(state: EditorState) {
  if (props.preset !== 'full') {
    frontmatter.value = [];
    return;
  }
  frontmatter.value = state.field(frontmatterField, false)?.entries ?? [];
}

function presentationOptions() {
  return {
    preset: props.preset,
    source: props.source,
    openFileLink: (href: string) => emit('openFileLink', href),
    resolveImageSrc: props.preset === 'full' ? (href: string) => resolveImageSrc(props.projectId, props.currentFilePath, href) : undefined,
    registerMermaidHost: props.preset === 'full' ? registerMermaidHost : undefined,
  };
}

// Keep selection, search and undo history when toggling the Markdown presentation.
watch(() => props.source, () => {
  const view = viewRef.value;
  if (!view)
    return;
  view.dispatch({ effects: presentation.reconfigure(markdownPresentation(presentationOptions())) });
  syncFrontmatter(view.state);
});

const label = new Compartment();
function labelExtension() {
  return props.ariaLabel ? EditorView.contentAttributes.of({ 'aria-label': props.ariaLabel }) : [];
}

watch(() => props.ariaLabel, () => {
  viewRef.value?.dispatch({ effects: label.reconfigure(labelExtension()) });
});

function mountEditor() {
  if (!hostRef.value)
    return;
  viewRef.value?.destroy();
  mermaidPortals.value = [];

  const extensions = createLiveMarkdownExtensions({
    ...presentationOptions(),
    readOnly: props.readOnly,
    placeholderText: props.placeholder,
    maxLength: props.maxLength,
    submitOnEnter: props.submitOnEnter,
    onChange(next) {
      if (next !== model.value)
        model.value = next;
      if (viewRef.value)
        syncFrontmatter(viewRef.value.state);
    },
    onSave: () => emit('save'),
    onCancel: () => emit('cancel'),
    onMentionTrigger: props.projects
      ? (q, coords) => {
          const usable = !!props.projects?.length;
          mentionQuery.value = usable ? q : null;
          mentionCoords.value = usable ? coords : null;
        }
      : undefined,
  });

  const contentAttrs: Record<string, string> = {};
  if (props.contentId)
    contentAttrs.id = props.contentId;

  const view = new EditorView({
    state: EditorState.create({
      doc: model.value,
      extensions: [
        ...extensions,
        label.of(labelExtension()),
        ...(Object.keys(contentAttrs).length
          ? [EditorView.contentAttributes.of(contentAttrs)]
          : []),
      ],
    }),
    parent: hostRef.value,
  });
  viewRef.value = view;
  syncFrontmatter(view.state);
}

watch(model, (next) => {
  const view = viewRef.value;
  if (!view)
    return;
  const current = view.state.doc.toString();
  if (current !== next) {
    view.dispatch({
      changes: { from: 0, to: current.length, insert: next },
    });
    syncFrontmatter(view.state);
  }
});

watch(
  () => [props.preset, props.projectId, props.currentFilePath],
  () => mountEditor(),
);
watch(
  () => props.readOnly,
  readOnly => viewRef.value?.dispatch({ effects: readOnlyCompartment.reconfigure(readOnlyExtension(!!readOnly)) }),
);

onMounted(mountEditor);
onBeforeUnmount(() => {
  viewRef.value?.destroy();
  viewRef.value = undefined;
  mermaidPortals.value = [];
});

defineExpose({
  focus() {
    viewRef.value?.focus();
  },
  revealLine(lineNumber: number) {
    const view = viewRef.value;
    if (!view)
      return;
    const clamped = Math.max(1, Math.min(view.state.doc.lines, lineNumber));
    const line = view.state.doc.line(clamped);
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
    });
    view.focus();
  },
  getView() {
    return viewRef.value;
  },
  topPosition() {
    const view = viewRef.value;
    if (!view)
      return undefined;
    const scrolled = view.scrollDOM.getBoundingClientRect().top - view.documentTop;
    return scrolled > 0 ? view.lineBlockAtHeight(scrolled).from : 0;
  },
  scrollToPosition(pos: number) {
    const view = viewRef.value;
    if (!view)
      return false;
    view.dispatch({ effects: EditorView.scrollIntoView(Math.min(pos, view.state.doc.length), { y: 'start', yMargin: 0 }) });
    return true;
  },
});
</script>

<template>
  <div
    class="live-md-root"
    :class="[`preset-${preset}`, { readonly: readOnly }]"
    @keydown.capture="onWrapperKeydown"
  >
    <div v-if="preset === 'full' && frontmatter.length" class="live-md-fm">
      <FrontmatterBar :entries="frontmatter" />
    </div>
    <div ref="hostRef" class="live-md-host scrollbar-on-hover" />

    <Teleport v-for="portal in mermaidPortals" :key="portal.id" :to="portal.host">
      <MermaidDiagramBlock
        :code="portal.code"
        :editable="!readOnly"
        @edit-source="editMermaidSource(portal)"
      />
    </Teleport>

    <Teleport to="body">
      <div
        v-if="mentionQuery !== null && filteredProjects.length && mentionCoords"
        class="codex-menu mention-popover"
        role="listbox"
        aria-label="选择关联项目"
        :style="{ left: `${mentionCoords.left}px`, top: `${mentionCoords.bottom + 4}px` }"
      >
        <button
          v-for="(item, idx) in filteredProjects"
          :key="item.value"
          type="button"
          role="option"
          class="mention-option"
          :aria-selected="idx === mentionIndex"
          @mousedown.prevent="pickMention(item)"
        >
          <FolderGit2 :size="14" />
          <span class="ellipsis">{{ item.label }}</span>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.live-md-root {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  width: 100%;
}
.live-md-root.preset-full {
  height: 100%;
  flex: 1;
}
.live-md-root.preset-compact {
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-border-strong);
  transition: box-shadow var(--transition-duration-basic) var(--cubic-enter);
}
.live-md-root.preset-compact:focus-within {
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--color-text) 45%, transparent);
}
.live-md-fm {
  padding: 12px var(--padding-toolbar) 0;
  flex-shrink: 0;
}
.live-md-host {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.live-md-root.preset-compact .live-md-host {
  max-height: max(140px, 34vh);
}
.mention-popover {
  position: fixed;
  min-width: 200px;
  max-width: 300px;
  z-index: 200;
}
.mention-option {
  width: 100%;
  min-height: 28px;
  padding: 5px 8px;
  border: 0;
  border-radius: var(--menu-item-radius);
  background: transparent;
  color: var(--color-text);
  justify-content: flex-start;
  font-size: var(--text-sm);
  font-weight: var(--font-ui-weight);
  gap: 8px;
}
.mention-option[aria-selected='true'],
.mention-option:hover {
  background: var(--color-background-secondary-ghost-hover);
}
</style>
