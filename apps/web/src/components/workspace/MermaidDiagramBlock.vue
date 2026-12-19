<script setup lang="ts">
import { Code2, Copy } from 'lucide-vue-next';
import { onMounted, ref, watch } from 'vue';
import { renderMermaid } from './mermaid';
import { useResolvedDark } from './pierreWorker';

const props = defineProps<{ code: string, editable?: boolean }>();
defineEmits<{ editSource: [] }>();

const isDark = useResolvedDark();
const svg = ref('');
const failed = ref('');
let renderSeq = 0;

async function renderDiagram() {
  const seq = ++renderSeq;
  failed.value = '';
  try {
    const out = await renderMermaid(props.code.trim(), isDark.value);
    if (seq === renderSeq)
      svg.value = out;
  }
  catch (err) {
    if (seq === renderSeq)
      failed.value = err instanceof Error ? err.message : 'Mermaid 图表语法解析失败';
  }
}

async function copyCode() {
  await navigator.clipboard.writeText(props.code);
}

onMounted(() => void renderDiagram());
watch([() => props.code, isDark], () => void renderDiagram());
</script>

<template>
  <div class="mermaid-card">
    <div class="mermaid-actions">
      <span class="mermaid-label">mermaid</span>
      <button v-if="editable" type="button" class="mermaid-btn" title="编辑 Mermaid 源码" @click="$emit('editSource')">
        <Code2 :size="13" />
      </button>
      <button type="button" class="mermaid-btn" title="复制代码" @click="copyCode">
        <Copy :size="13" />
      </button>
    </div>
    <div v-if="failed" class="mermaid-error">
      <small>{{ failed }}</small>
      <pre>{{ code }}</pre>
    </div>
    <div v-else-if="svg" class="mermaid-svg" v-html="svg" />
    <div v-else class="mermaid-loading">
      <span class="gp-spinner" />
    </div>
  </div>
</template>

<style scoped>
.mermaid-card {
  position: relative;
  margin: 8px 0;
  padding: 16px;
  border-radius: var(--radius-lg);
  border: var(--border-hairline-width) solid var(--color-border);
  background: var(--codeblock-background-color);
  overflow-x: auto;
}
.mermaid-actions {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.mermaid-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  margin-right: 4px;
}
.mermaid-btn {
  width: 24px;
  height: 24px;
  min-height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
}
.mermaid-btn:hover {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text);
}
.mermaid-svg {
  display: flex;
  justify-content: center;
}
.mermaid-svg :deep(svg) {
  max-width: 100%;
  height: auto;
}
.mermaid-error small {
  color: var(--color-text-danger);
}
.mermaid-error pre {
  margin: 6px 0 0;
  font-size: 12px;
}
.mermaid-loading {
  display: flex;
  justify-content: center;
  padding: 20px;
}
</style>
