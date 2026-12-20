<script setup lang="ts">
import type { FileDiffMetadata } from '@pierre/diffs';
import { FileDiff, parseDiffFromFile, parsePatchFiles } from '@pierre/diffs';
import { useElementSize, useStorage } from '@vueuse/core';
import { WrapText } from 'lucide-vue-next';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Button, SegmentedControl } from '@/components/ui';
import {
  getSharedPierreWorkerPool,
  resolveEffectiveDiffStyle,
  useResolvedDark,
} from './pierreWorker';

const props = withDefaults(defineProps<{
  oldContent?: string | null
  newContent?: string | null
  filename?: string
  patch?: string
  showToolbar?: boolean
  disableFileHeader?: boolean
}>(), {
  showToolbar: true,
  disableFileHeader: false,
});

const emit = defineEmits<{ splitChange: [split: boolean] }>();
const hostRef = ref<HTMLElement>();
const { width: hostWidth } = useElementSize(hostRef);
const isDark = useResolvedDark();
const diffViewMode = useStorage<'auto' | 'split' | 'unified'>('gp-diff-view-mode', 'auto');
const wrapLines = useStorage('gp-diff-wrap', false);
const wordDiffs = useStorage('gp-diff-word', true);
const ignoreWhitespace = useStorage('gp-diff-ignore-whitespace', false);
const expandUnchanged = useStorage('gp-diff-expand-unchanged', false);
// Patches only carry the context git wrote, so whitespace and expansion need both full files.
const fullFiles = computed(() => !props.patch && (props.oldContent !== undefined || props.newContent !== undefined));

const modeOptions = [
  { label: '自动', value: 'auto' as const },
  { label: '分栏', value: 'split' as const },
  { label: '单栏', value: 'unified' as const },
];

const parsedFiles = computed<FileDiffMetadata[]>(() => {
  if (props.patch) {
    try {
      const patches = parsePatchFiles(props.patch);
      return patches.flatMap(p => p.files);
    }
    catch {
      return [];
    }
  }
  if (props.oldContent !== undefined || props.newContent !== undefined) {
    const name = props.filename || 'file.txt';
    try {
      return [
        parseDiffFromFile(
          { name, contents: props.oldContent ?? '' },
          { name, contents: props.newContent ?? '' },
          { ignoreWhitespace: ignoreWhitespace.value },
        ),
      ];
    }
    catch {
      return [];
    }
  }
  return [];
});

const whitespaceOnly = computed(() =>
  fullFiles.value && ignoreWhitespace.value && (props.oldContent ?? '') !== (props.newContent ?? '')
  && parsedFiles.value.every(file => !file.hunks.length));

let instances: FileDiff[] = [];

function cleanup() {
  for (const inst of instances)
    inst.cleanUp();
  instances = [];
  if (hostRef.value)
    hostRef.value.replaceChildren();
}

function renderAll() {
  cleanup();
  const host = hostRef.value;
  if (!host)
    return;
  const files = parsedFiles.value;
  if (!files.length) {
    emit('splitChange', false);
    return;
  }

  const pool = getSharedPierreWorkerPool();
  const themeType = isDark.value ? 'dark' : 'light';
  const widthPx = hostWidth.value || host.clientWidth || 800;

  let hasSplit = false;
  for (const meta of files) {
    const additions = meta.hunks.reduce((sum, h) => sum + h.additionLines, 0);
    const deletions = meta.hunks.reduce((sum, h) => sum + h.deletionLines, 0);
    const diffStyle = resolveEffectiveDiffStyle(diffViewMode.value, { additions, deletions }, widthPx);

    hasSplit ||= diffStyle === 'split';

    const wrapper = document.createElement('div');
    wrapper.className = 'pierre-diff-item';
    host.appendChild(wrapper);

    const inst = new FileDiff(
      {
        theme: { light: 'github-light', dark: 'github-dark' },
        themeType,
        diffStyle,
        overflow: wrapLines.value ? 'wrap' : 'scroll',
        lineDiffType: wordDiffs.value ? 'word' : 'none',
        hunkSeparators: fullFiles.value ? 'line-info' : 'simple',
        expandUnchanged: fullFiles.value && expandUnchanged.value,
        disableFileHeader: props.disableFileHeader && files.length === 1,
      },
      pool,
    );
    inst.render({ fileDiff: meta, containerWrapper: wrapper });
    instances.push(inst);
  }
  emit('splitChange', hasSplit);
}

onMounted(renderAll);
watch(
  [parsedFiles, diffViewMode, wrapLines, wordDiffs, expandUnchanged, () => hostWidth.value >= 900],
  renderAll,
);
watch(isDark, (dark) => {
  const themeType = dark ? 'dark' : 'light';
  for (const inst of instances)
    inst.setThemeType(themeType);
});
onBeforeUnmount(() => {
  emit('splitChange', false);
  cleanup();
});
</script>

<template>
  <div class="diff-viewer-root codex-code-surface">
    <div v-if="showToolbar" class="diff-toolbar">
      <SegmentedControl v-model="diffViewMode" :options="modeOptions" aria-label="差异视图模式" />
      <Button
        variant="ghost"
        size="sm"
        :aria-pressed="wrapLines"
        title="切换自动换行"
        @click="wrapLines = !wrapLines"
      >
        <WrapText :size="14" />换行
      </Button>
      <Button
        variant="ghost"
        size="sm"
        :aria-pressed="wordDiffs"
        title="切换词级差异高亮"
        @click="wordDiffs = !wordDiffs"
      >
        词级差异
      </Button>
      <template v-if="fullFiles">
        <Button
          variant="ghost"
          size="sm"
          :aria-pressed="ignoreWhitespace"
          title="忽略行首行尾空白的改动"
          @click="ignoreWhitespace = !ignoreWhitespace"
        >
          隐藏空白
        </Button>
        <Button
          variant="ghost"
          size="sm"
          :aria-pressed="expandUnchanged"
          title="显示全部未变更的行"
          @click="expandUnchanged = !expandUnchanged"
        >
          展开全部
        </Button>
      </template>
      <span class="grow" />
      <small v-if="parsedFiles.length > 1" class="muted">{{ parsedFiles.length }} 个文件</small>
    </div>

    <p v-if="whitespaceOnly" class="whitespace-note muted">
      两侧只有空白差异，已按「隐藏空白」折叠。
      <Button variant="link" @click="ignoreWhitespace = false">
        显示空白改动
      </Button>
    </p>
    <div ref="hostRef" class="diff-host scrollbar-on-hover" />

    <div v-if="!parsedFiles.length" class="empty">
      <pre v-if="patch && patch.trim()" class="fallback-pre">{{ patch }}</pre>
      <span v-else>没有可展示的文本差异</span>
    </div>
  </div>
</template>

<style scoped>
.diff-viewer-root {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  flex: 1;
}
.diff-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: var(--hairline) solid var(--color-border);
  background: var(--color-surface);
  flex-shrink: 0;
}
.diff-host {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 8px;
}
.diff-host :deep(.pierre-diff-item) {
  border-radius: var(--radius-lg);
  overflow: hidden;
  border: var(--hairline) solid var(--color-border);
}
.whitespace-note {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  padding: 10px 12px 0;
  font-size: var(--text-sm);
}
.fallback-pre {
  text-align: left;
  width: 100%;
  font-size: 12px;
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--color-surface-tertiary);
}
</style>
