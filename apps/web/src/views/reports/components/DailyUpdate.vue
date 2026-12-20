<script setup lang="ts">
import { dailyTextLimit } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import LiveMarkdownEditor from '@/components/editor/LiveMarkdownEditor.vue';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui';
import { useDailyChanges } from '../composables/useDailyChanges';
import { useReports } from '../composables/useReports';

const { current, versions, busy, changed, generate, appendDaily, appendRequest } = useReports();
const { changes, failed, reload } = useDailyChanges(() => current.value?.id === versions.value[0]?.id ? current.value?.id : undefined);
const draft = ref('');
const token = ref('');
const repeated = ref<string[]>([]);
const stale = computed(() => token.value !== changes.value?.token);
const summary = computed(() => {
  const { commits, notes } = changes.value ?? {};
  return [commits && `${commits} 次提交`, notes && `${notes} 条工作记录`].filter(Boolean).join('、');
});
function preview() {
  if (changes.value?.status === 'append') {
    draft.value = changes.value.text;
    repeated.value = changes.value.repeated ?? [];
    token.value = changes.value.token;
  }
}
// Consume the dashboard request once. Later refreshes must never reopen a dismissed preview.
watch([appendRequest, changes, failed, changed, busy], () => {
  if (!appendRequest.value || appendRequest.value !== current.value?.id)
    return;
  const canPreview = !failed.value && !changed.value && !busy.value;
  if (!changes.value && canPreview)
    return;
  appendRequest.value = '';
  if (canPreview)
    preview();
}, { immediate: true });

async function submit() {
  if (!current.value || stale.value || busy.value || changed.value)
    return;
  await appendDaily({ id: current.value.id, token: token.value, text: draft.value });
  reload();
}
</script>

<template>
  <div v-if="failed || changes?.status === 'append' || changes?.status === 'review'" class="daily-update">
    <template v-if="failed">
      未能检查新增进展
      <Button @click="reload">
        重试
      </Button>
    </template>
    <template v-else-if="changed">
      请先保存正文和手动补充，再核对新增进展。
    </template>
    <template v-else-if="changes?.status === 'append'">
      新增 {{ summary }}
      <Button :disabled="busy" @click="preview">
        核对新增进展
      </Button>
    </template>
    <template v-else>
      {{ changes?.message }}
      <Button :disabled="busy" @click="generate(current)">
        重新生成
      </Button>
    </template>
  </div>
  <Dialog :open="!!token" @update:open="!$event && !busy && (token = '')">
    <DialogContent class="daily-dialog">
      <DialogTitle>核对新增进展</DialogTitle>
      <DialogDescription>
        <template v-if="stale">
          来源或版本已变化，请复制需要保留的文字，关闭后在最新版本重新核对。
        </template>
        <template v-else>
          {{ summary }}。可直接改写下方内容。{{ changes?.commits ? '将更新代码统计，' : '' }}保留原正文和手动补充，另存为新草稿。
        </template>
      </DialogDescription>
      <details v-if="repeated.length">
        <summary>原稿同题的新增提交（{{ repeated.length }}），将计入统计</summary>
        <ul>
          <li v-for="(subject, index) in repeated" :key="index">
            {{ subject }}
          </li>
        </ul>
      </details>
      <LiveMarkdownEditor v-model="draft" preset="compact" aria-label="补充内容" :read-only="busy" :max-length="dailyTextLimit" />
      <footer>
        <Button :disabled="busy" @click="token = ''">
          取消
        </Button>
        <Button variant="solid" :disabled="busy || changed || stale || !draft.trim() || draft.length > dailyTextLimit" @click="submit">
          补入并另存草稿
        </Button>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.daily-update,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.daily-update {
  padding: 8px 12px;
  color: var(--color-text-info);
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-xl);
  font-size: var(--text-xs);
}
.daily-dialog {
  width: min(580px, 92vw);
  max-height: 85vh;
  overflow: auto;
}
footer {
  justify-content: flex-end;
}
</style>
