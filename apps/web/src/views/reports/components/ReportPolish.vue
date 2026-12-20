<script setup lang="ts">
import { TextCursorInput } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui';
import { useAiReadiness } from '@/services/aiReadiness';
import { useReports } from '../composables/useReports';

const { post, notify } = useApp();
const { busy, changed, body, id, tab } = useReports();
const readiness = useAiReadiness();
const reason = computed(() => {
  if (changed.value)
    return '请先保存当前修改。';
  const missing = readiness.value.missing;
  return missing ? `AI 暂不可用：${missing.label}，${missing.detail}。` : '';
});
const review = ref<{ text: string, target: string, token: string }>();
const action = ref('');
const open = ref(false);
const result = ref('');
async function prepare(kind: string) {
  if (busy.value || reason.value)
    return;
  busy.value = true;
  result.value = '';
  action.value = kind;
  try {
    review.value = await post('/reports/polish/preview', { id: id.value, action: kind });
    open.value = true;
  }
  catch (e) {
    notify(String(e), 'error');
  }
  finally {
    busy.value = false;
  }
}
async function send() {
  if (!review.value || busy.value)
    return;
  busy.value = true;
  try {
    const answer = await post<{ text: string }>('/reports/polish', {
      id: id.value,
      action: action.value,
      token: review.value.token,
    });
    result.value = answer.text;
  }
  catch (e) {
    open.value = false;
    notify(String(e), 'error');
  }
  finally {
    busy.value = false;
  }
}
function apply() {
  if (!result.value || changed.value)
    return;
  body.value = result.value;
  tab.value = '编辑';
  open.value = false;
}
</script>

<template>
  <h2 class="toolbar">
    <TextCursorInput :size="16" />AI 润色
  </h2>
  <div class="toolbar">
    <Button
      v-for="kind in ['精简内容', '调整语气']"
      :key="kind"
      variant="outline"
      :disabled="busy || !!reason"
      @click="prepare(kind)"
    >
      {{ kind }}
    </Button>
  </div>
  <p v-if="reason" class="muted small">
    {{ reason }}
  </p>
  <Dialog v-model:open="open">
    <DialogContent>
      <template #header>
        <DialogTitle>{{ action }} · {{ result ? '预览结果' : '审核发送内容' }}</DialogTitle>
        <DialogDescription class="destination">
          {{ review?.target }}
        </DialogDescription>
      </template>
      <p>
        {{
          result
            ? '应用后仅替换编辑区正文，仍需保存为新版本。'
            : '请检查以下提示词和正文是否包含敏感信息。手动补充不会发送。'
        }}
      </p>
      <pre>{{ result || review?.text }}</pre>
      <template #footer>
        <Button variant="outline" @click="open = false">
          关闭
        </Button>
        <Button v-if="result" :disabled="!!changed" @click="apply">
          应用到草稿
        </Button>
        <Button v-else :disabled="busy" @click="send">
          {{
            busy ? '正在处理…' : '确认发送给模型'
          }}
        </Button>
      </template>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.destination {
  overflow-wrap: anywhere;
}
pre {
  margin: 14px 0 0;
  font-size: 13px;
  user-select: text;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding: 14px;
  background: var(--side);
  border-radius: var(--radius-md);
  line-height: 1.7;
}
</style>
