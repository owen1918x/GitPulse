<script setup lang="ts">
import type { FrontmatterEntry } from './codemirror/frontmatter';
import { ChevronDown, ChevronRight } from 'lucide-vue-next';
import { ref } from 'vue';

defineProps<{ entries: FrontmatterEntry[] }>();
const expanded = ref(true);
</script>

<template>
  <div v-if="entries.length" class="fm-bar">
    <button type="button" class="fm-toggle" :aria-expanded="expanded" @click="expanded = !expanded">
      <ChevronDown v-if="expanded" :size="14" />
      <ChevronRight v-else :size="14" />
      <span>文档属性</span>
      <small>{{ entries.length }}</small>
    </button>
    <dl v-if="expanded" class="fm-grid">
      <template v-for="entry in entries" :key="entry.key">
        <dt>{{ entry.key }}</dt>
        <dd>
          <template v-if="Array.isArray(entry.value)">
            <span v-for="(item, idx) in entry.value" :key="idx" class="fm-chip">{{ item }}</span>
          </template>
          <span v-else>{{ entry.value }}</span>
        </dd>
      </template>
    </dl>
  </div>
</template>

<style scoped>
.fm-bar {
  margin-bottom: 12px;
  border: var(--border-hairline-width) solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-token-bg-fog);
  padding: 6px 10px;
  font-size: var(--text-xs);
}
.fm-toggle {
  border: 0;
  background: transparent;
  padding: 2px 4px;
  min-height: 22px;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  gap: 5px;
}
.fm-toggle:hover {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text);
}
.fm-toggle small {
  color: var(--color-text-tertiary);
}
.fm-grid {
  margin: 6px 4px 2px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 14px;
  align-items: baseline;
}
dt {
  color: var(--color-text-tertiary);
  font-weight: var(--font-weight-medium);
}
dd {
  margin: 0;
  color: var(--color-text);
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  overflow-wrap: anywhere;
}
.fm-chip {
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--alpha-06);
  color: var(--color-text-secondary);
}
</style>
