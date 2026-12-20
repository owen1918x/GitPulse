<script setup lang="ts">
import { ChevronDown, Download, Printer } from 'lucide-vue-next';
import { ref } from 'vue';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import { useReports } from '../composables/useReports';

const { busy, changed, file, download } = useReports();
const expanded = ref(false);
const formats = [
  ['md', 'Markdown', '.md'],
  ['docx', 'Word 文档', '.docx'],
  ['xlsx', 'Excel 明细', '.xlsx'],
  ['pdf', '打印或存为 PDF', ''],
];
function exportAs(format: string) {
  if (changed.value || busy.value)
    return;
  expanded.value = false;
  file.value = format;
  void download();
}
</script>

<template>
  <div class="exports" :title="changed ? '保存新版本后即可导出' : undefined">
    <Button
      variant="outline"
      title="导出 Markdown"
      :disabled="busy || !!changed"
      @click="exportAs('md')"
    >
      <Download :size="15" />导出
    </Button>
    <Popover v-model:open="expanded">
      <PopoverTrigger as-child>
        <Button
          variant="outline"
          aria-label="更多导出格式"
          title="更多导出格式"
          :disabled="busy || !!changed"
        >
          <ChevronDown :size="14" />
        </Button>
      </PopoverTrigger>
      <PopoverContent class="w-auto p-0" align="end" aria-label="选择导出格式">
        <div class="formats">
          <Button
            v-for="[value, title, ext] of formats"
            :key="value"
            variant="ghost"
            @click="exportAs(value)"
          >
            {{ title }}<small v-if="ext">{{ ext }}</small><Printer v-else :size="14" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  </div>
</template>

<style scoped>
.exports {
  display: flex;
}
.exports button:first-child {
  border-radius: 6px 0 0 6px;
}
.exports button:last-child {
  border-radius: 0 6px 6px 0;
  padding-inline: 6px;
  margin-left: -1px;
}
.exports button:focus-visible {
  z-index: 1;
}
.formats {
  display: grid;
  width: 196px;
  padding: 5px;
}
.formats button {
  width: 100%;
  justify-content: space-between;
}
.formats small,
.formats svg {
  color: var(--sub);
}
.formats button:last-child {
  border-top: var(--hairline) solid var(--color-border);
  border-radius: 0;
  margin-top: 4px;
}
</style>
