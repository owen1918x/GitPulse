<script setup lang="ts">
import type { Report } from '@gitpulse/shared';
import { conciseProgress, progressExcerpt } from '@gitpulse/shared';
import { Copy, PencilLine } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import LiveMarkdownEditor from '@/components/editor/LiveMarkdownEditor.vue';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, SegmentedControl } from '@/components/ui';

const props = defineProps<{ report: Report, body: string, manual: string, busy: boolean }>();
const { notify } = useApp();
const excerpt = computed(() => progressExcerpt(props.report, props.body, props.manual));
const open = ref(false);
const copying = ref(false);
const format = ref<'full' | 'short'>('full');
const original = ref('');
const brief = ref('');
const draft = ref('');
const initial = ref('');
const edited = computed(() => draft.value !== initial.value);
const formats = computed(() => [
  { value: 'full' as const, label: '原文', disabled: edited.value || copying.value },
  { value: 'short' as const, label: '简洁', disabled: edited.value || copying.value },
]);
const hint = computed(() => excerpt.value === undefined
  ? '统计区已修改，无法自动分离进展'
  : excerpt.value ? '只复制进展和手动补充，保留 Markdown 格式' : '暂无可复制的进展');

function selectFormat(value: 'full' | 'short') {
  format.value = value;
  initial.value = value === 'full' ? original.value : brief.value;
  draft.value = initial.value;
}

function preview() {
  if (!excerpt.value)
    return;
  original.value = excerpt.value;
  brief.value = conciseProgress(props.report, props.body, props.manual) ?? '';
  selectFormat('full');
  open.value = true;
}

async function copy(text: string | undefined) {
  if (!text?.trim() || copying.value || props.busy)
    return;
  copying.value = true;
  try {
    await navigator.clipboard.writeText(text);
    open.value = false;
    notify('已复制进展');
  }
  catch {
    if (!open.value)
      preview();
    notify('无法写入剪贴板，请在预览中手动复制', 'error');
  }
  finally {
    copying.value = false;
  }
}
</script>

<template>
  <div class="progress-copy" :title="hint">
    <Button variant="ghost" :disabled="busy || copying || !excerpt" @click="copy(excerpt)">
      <Copy :size="14" />复制进展
    </Button>
    <Button
      variant="ghost" aria-label="预览和调整进展" title="预览和调整进展"
      :disabled="busy || copying || !excerpt" @click="preview"
    >
      <PencilLine :size="14" />
    </Button>
  </div>
  <Dialog :open="open" @update:open="!copying && !edited && (open = $event)">
    <DialogContent class="progress-preview" :show-close="!edited && !copying">
      <DialogTitle>预览和调整进展</DialogTitle>
      <DialogDescription>
        已省去日报标题和统计区，包含手动补充。这里的修改只用于本次复制，不会写回报告。
      </DialogDescription>
      <div v-if="brief" class="formats">
        <SegmentedControl
          :model-value="format"
          aria-label="摘录格式"
          :options="formats"
          @update:model-value="selectFormat"
        />
        <span class="muted">{{ edited ? '已临时修改，撤销修改后可切换格式' : '简洁版可省去重复主题、部分功能标签和提交次数' }}</span>
      </div>
      <LiveMarkdownEditor :key="format" v-model="draft" source preset="compact" aria-label="进展摘录" :read-only="copying" />
      <footer>
        <Button variant="outline" :disabled="copying" @click="open = false">
          {{ edited ? '放弃修改' : '取消' }}
        </Button>
        <Button variant="solid" :disabled="busy || copying || !draft.trim()" @click="copy(draft)">
          复制当前内容
        </Button>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.progress-copy,
footer {
  display: flex;
  align-items: center;
  gap: 4px;
}
.progress-copy button {
  padding-inline: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-info);
}
.progress-preview {
  width: min(620px, 92vw);
  max-height: 85vh;
  overflow: auto;
}
.formats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-size: var(--text-xs);
}
footer {
  justify-content: flex-end;
  gap: 8px;
}
</style>
