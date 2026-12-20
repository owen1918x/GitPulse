<script setup lang="ts">
import { ListboxContent, ListboxItem, ListboxRoot } from 'reka-ui';
import { onMounted, ref } from 'vue';

defineProps<{ count: number, label: string }>();
const selected = defineModel<number>({ required: true });
const root = ref<HTMLElement>();
const listbox = ref<{ highlightItem: (value: number) => void }>();
onMounted(() => {
  const list = root.value?.querySelector<HTMLElement>('[role=listbox]');
  if (list)
    list.scrollTop = (selected.value - 2) * 32;
});
</script>

<template>
  <div ref="root" class="column">
    <small>{{ label }}</small>
    <ListboxRoot ref="listbox" v-model="selected" selection-behavior="replace" @entry-focus.prevent="listbox?.highlightItem(selected)">
      <ListboxContent :aria-label="label" class="list">
        <ListboxItem v-for="i in count" :key="i" :value="i - 1" class="unit">
          {{
            String(i - 1).padStart(2, '0')
          }}
        </ListboxItem>
      </ListboxContent>
    </ListboxRoot>
  </div>
</template>

<style scoped>
.column {
  text-align: center;
  position: relative;
  padding: 6px 4px;
}
.column + .column {
  border-left: var(--hairline) solid var(--color-border);
}
small {
  display: block;
  margin-bottom: 5px;
}
.list {
  height: 160px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--color-border) transparent;
}
.unit {
  height: 32px;
  line-height: 32px;
  border-radius: 6px;
  cursor: var(--cursor-interaction);
  font-variant-numeric: tabular-nums;
  transition:
    background-color 0.14s,
    color 0.14s;
}
.unit:hover {
  background: var(--soft);
}
.unit[data-state='checked'] {
  color: var(--blue);
  background: var(--accent);
  font-weight: 600;
}
.unit:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: -2px;
}
</style>
