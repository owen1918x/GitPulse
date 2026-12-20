<script setup lang="ts">
import type { FileContents } from '@pierre/diffs';
import { File } from '@pierre/diffs';
import { Editor } from '@pierre/diffs/edit';
import { useStorage } from '@vueuse/core';
import { CornerDownLeft, Lock, WrapText, X } from 'lucide-vue-next';
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getSharedPierreWorkerPool, useResolvedDark } from '@/components/editor/pierreWorker';
import { Button, Input } from '@/components/ui';

const props = withDefaults(defineProps<{
  filename: string
  content: string
  readonly?: boolean
  lineToReveal?: number | null
}>(), {
  readonly: false,
  lineToReveal: null,
});

const emit = defineEmits<{
  'update:content': [value: string]
  'save': []
  'lineRevealed': []
}>();

const hostRef = ref<HTMLElement>();
const goToFormRef = ref<HTMLFormElement>();
const isDark = useResolvedDark();
const wrapLines = useStorage('gp-code-wrap', false);
const goToOpen = ref(false);
const goToValue = ref('');

let fileInst: File | null = null;
let editorInst: Editor<'file'> | null = null;
let detachEditor: (() => void) | null = null;
let mountSeq = 0;
let lastEmittedContent: string | null = null;

function cleanup() {
  mountSeq++;
  try {
    detachEditor?.();
  }
  catch {}
  detachEditor = null;
  try {
    editorInst?.cleanUp('discard');
  }
  catch {}
  editorInst = null;
  try {
    fileInst?.cleanUp();
  }
  catch {}
  fileInst = null;
  if (hostRef.value)
    hostRef.value.replaceChildren();
}

async function mountCodeFile() {
  cleanup();
  const host = hostRef.value;
  if (!host)
    return;
  const seq = ++mountSeq;

  const wrapper = document.createElement('div');
  wrapper.className = 'pierre-code-wrap';
  host.appendChild(wrapper);

  const pool = getSharedPierreWorkerPool();
  const themeType = isDark.value ? 'dark' : 'light';
  const fileData: FileContents = {
    name: props.filename || 'untitled.txt',
    contents: props.content,
    cacheKey: `gp-file:${props.filename}:${seq}`,
  };

  const inst = new File(
    {
      theme: { light: 'github-light', dark: 'github-dark' },
      themeType,
      overflow: wrapLines.value ? 'wrap' : 'scroll',
      disableFileHeader: true,
      onEditComplete(event) {
        event.file.cacheKey = `gp-file:${props.filename}:${Date.now()}`;
        return 'accept';
      },
    },
    pool,
  );
  fileInst = inst;
  inst.render({ file: fileData, containerWrapper: wrapper });

  if (!props.readonly) {
    try {
      await inst.prepareForEditing();
    }
    catch {
      return;
    }
    if (seq !== mountSeq || fileInst !== inst)
      return;

    const editor = new Editor('file', {
      searchPanel: 'editor',
      ownsVerticalViewport: false,
      onChange(event) {
        const nextText = event.file.contents;
        lastEmittedContent = nextText;
        if (nextText !== props.content)
          emit('update:content', nextText);
      },
    });
    editorInst = editor;
    detachEditor = editor.edit(inst);
  }

  if (seq === mountSeq && props.lineToReveal) {
    revealLine(props.lineToReveal);
    emit('lineRevealed');
  }
}

function revealLine(lineNumber: number) {
  const safeLine = Math.max(1, Math.floor(lineNumber));
  if (editorInst) {
    editorInst.focus({ lineNumber: safeLine, character: 0 });
    return;
  }
  fileInst?.setSelectedLines({ start: safeLine, end: safeLine });
}

function openGoToLine() {
  goToOpen.value = true;
  goToValue.value = '';
  void nextTick(() => {
    goToFormRef.value?.querySelector('input')?.focus();
  });
}

function submitGoToLine() {
  const num = Number.parseInt(goToValue.value.trim(), 10);
  if (Number.isFinite(num) && num >= 1)
    revealLine(num);
  goToOpen.value = false;
}

function onKeydown(event: KeyboardEvent) {
  const mod = event.metaKey || event.ctrlKey;
  if (!mod)
    return;
  const key = event.key.toLowerCase();
  if (key === 's') {
    event.preventDefault();
    emit('save');
  }
  else if (key === 'g') {
    event.preventDefault();
    openGoToLine();
  }
}

watch(
  () => [props.filename, props.readonly, wrapLines.value],
  () => {
    lastEmittedContent = null;
    void mountCodeFile();
  },
);

watch(
  () => props.content,
  (next) => {
    if (lastEmittedContent !== null && next === lastEmittedContent) {
      lastEmittedContent = null;
      return;
    }
    lastEmittedContent = null;
    void mountCodeFile();
  },
);

watch(isDark, (dark) => {
  fileInst?.setThemeType(dark ? 'dark' : 'light');
});

watch(
  () => props.lineToReveal,
  (line) => {
    if (line) {
      revealLine(line);
      emit('lineRevealed');
    }
  },
);

onMounted(() => void mountCodeFile());
onBeforeUnmount(cleanup);

defineExpose({
  revealLine,
  openGoToLine,
  focus() {
    editorInst?.focus();
  },
  scrollElement() {
    return hostRef.value;
  },
});
</script>

<template>
  <div class="code-editor-root codex-code-surface" @keydown.capture="onKeydown">
    <div class="code-mini-bar">
      <span v-if="readonly" class="readonly-pill">
        <Lock :size="12" />只读预览
      </span>
      <span class="grow" />
      <Button
        variant="ghost"
        size="sm"
        title="跳转至指定行 (Ctrl/Cmd+G)"
        @click="openGoToLine"
      >
        跳转行
      </Button>
      <Button
        variant="ghost"
        size="sm"
        :aria-pressed="wrapLines"
        title="切换自动换行"
        @click="wrapLines = !wrapLines"
      >
        <WrapText :size="13" />换行
      </Button>
    </div>

    <form
      v-if="goToOpen"
      ref="goToFormRef"
      class="goto-popover"
      @submit.prevent="submitGoToLine"
    >
      <Input
        v-model="goToValue"
        type="number"
        min="1"
        placeholder="输入行号并回车…"
        aria-label="跳转到行号"
        @keydown.escape.stop="goToOpen = false"
      />
      <Button type="submit" size="sm" variant="soft" aria-label="跳转">
        <CornerDownLeft :size="13" />
      </Button>
      <Button type="button" size="sm" variant="ghost" uniform aria-label="关闭" @click="goToOpen = false">
        <X :size="13" />
      </Button>
    </form>

    <div ref="hostRef" class="code-host scrollbar-on-hover" />
  </div>
</template>

<style scoped>
.code-editor-root {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  background: var(--color-surface);
}
.code-mini-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  min-height: 28px;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
  background: var(--color-surface);
  flex-shrink: 0;
}
.readonly-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-text-secondary);
  background: var(--color-surface-tertiary);
  border-radius: var(--radius-full);
  padding: 1px 8px;
}
.goto-popover {
  position: absolute;
  top: 34px;
  right: 12px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border-radius: var(--radius-lg);
  background: var(--color-surface-elevated-secondary);
  border: var(--hairline) solid var(--color-border);
  box-shadow: var(--shadow-lg);
  width: 240px;
}
.code-host {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.code-host :deep(.pierre-code-wrap) {
  min-height: 100%;
}
</style>
