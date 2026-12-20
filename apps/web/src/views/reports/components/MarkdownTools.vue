<script setup lang="ts">
import { Bold, Code, Heading2, Italic, List, ListOrdered, Quote } from 'lucide-vue-next';
import { nextTick } from 'vue';
import { Button } from '@/components/ui';
import { useReports } from '../composables/useReports';

const { body, busy } = useReports();
const actions = [
  { title: '二级标题', icon: Heading2, before: '## ' },
  { title: '加粗', icon: Bold, before: '**', after: '**' },
  { title: '斜体', icon: Italic, before: '*', after: '*' },
  { title: '无序列表', icon: List, before: '- ' },
  { title: '有序列表', icon: ListOrdered, before: '1. ' },
  { title: '引用', icon: Quote, before: '> ' },
  { title: '行内代码', icon: Code, before: '`', after: '`' },
];
async function apply(before: string, after = '') {
  const input = document.querySelector<HTMLTextAreaElement>('#report-body');
  if (!input || busy.value)
    return;
  const start = after
    ? input.selectionStart
    : input.value.slice(0, input.selectionStart).lastIndexOf('\n') + 1;
  const end = input.selectionEnd;
  const selection = input.value.slice(start, end);
  const content = after
    ? before + (selection || '文字') + after
    : selection
        .split('\n')
        .map((line, index) => (before === '1. ' ? `${String(index + 1)}. ` : before) + line)
        .join('\n');
  body.value = input.value.slice(0, start) + content + input.value.slice(end);
  await nextTick();
  input.focus();
  input.setSelectionRange(start + before.length, start + content.length - after.length);
}
</script>

<template>
  <div class="toolbar" role="group" aria-label="正文格式">
    <Button
      v-for="a in actions"
      :key="a.title"
      variant="ghost" uniform
      :title="a.title"
      :aria-label="a.title"
      :disabled="busy"
      @mousedown.prevent
      @click="apply(a.before, a.after)"
    >
      <component :is="a.icon" :size="16" />
    </Button>
  </div>
</template>

<style scoped>
.toolbar {
  gap: 1px;
}
button {
  width: 28px;
  min-height: 28px;
  padding: 0;
  color: var(--sub);
}
</style>
