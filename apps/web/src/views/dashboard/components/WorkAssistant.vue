<script setup lang="ts">
import type { WorkPreview, WorkProposalSet } from '@gitpulse/shared';
import { Sparkles } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui';

const props = defineProps<{ version: string }>();
const emit = defineEmits<{ applied: [] }>();
const { state, filter, post, notify } = useApp();
const opened = ref(false);
const preview = ref<WorkPreview>();
const result = ref<WorkProposalSet>();
const selected = ref<number[]>([]);
const loading = ref('');
const error = ref('');
const count = computed(() => result.value?.proposals.length ?? preview.value?.inputs.length ?? 0);
let sequence = 0;

function close() {
  sequence++;
  opened.value = false;
  preview.value = undefined;
  result.value = undefined;
  selected.value = [];
  loading.value = '';
  error.value = '';
}
watch(() => JSON.stringify([props.version, state.config.provider, state.config.providers, state.projects.map(p => [p.id, p.ai, p.link, p.enabled, p.name])]), close);

function toggle(index: number) {
  selected.value = selected.value.includes(index)
    ? selected.value.filter(i => i !== index)
    : [...selected.value, index];
}
function selectAll() {
  selected.value = selected.value.length === count.value
    ? []
    : Array.from({ length: count.value }, (_, i) => result.value ? i : i + 1);
}
async function advance() {
  if (loading.value)
    return;
  const turn = ++sequence;
  const context = { filter, version: props.version };
  opened.value = true;
  error.value = '';
  try {
    if (!preview.value) {
      loading.value = '正在本地核对可用来源…';
      const data = await post<WorkPreview>('/ai/work/preview', context);
      if (turn === sequence)
        preview.value = data;
      return;
    }
    if (!selected.value.length)
      return;
    if (!result.value) {
      loading.value = '正在分析所选来源…';
      const data = await post<WorkProposalSet>('/ai/work/run', { ...context, selected: selected.value, token: preview.value.token });
      if (turn === sequence) {
        selected.value = [];
        result.value = data;
      }
      return;
    }
    loading.value = '正在应用建议…';
    await post('/ai/work/apply', { ...context, ...result.value, selected: selected.value });
    notify('整理已保存，可一次撤销本批更改');
    emit('applied');
    close();
  }
  catch (e) {
    if (turn === sequence) {
      error.value = e instanceof Error ? e.message : '暂时无法整理，请稍后重试';
      result.value = undefined;
      preview.value = undefined;
      selected.value = [];
    }
  }
  finally {
    if (turn === sequence)
      loading.value = '';
  }
}
</script>

<template>
  <Button variant="ghost" @click="advance">
    <Sparkles />AI 整理
  </Button>
  <Dialog :open="opened" @update:open="v => !v && !(loading && result) && close()">
    <DialogContent class="assistant">
      <DialogTitle>{{ result ? '核对整理建议' : '选择要整理的来源' }}</DialogTitle>
      <DialogDescription>
        {{ result ? '仅应用勾选的建议。多条来源将合并并命名，单条只改名。' : '仅发送勾选的项目名、类型与下方文本，不发送文件、差异或历史记录。' }}
      </DialogDescription>
      <small v-if="preview">{{ preview.target }} · 本机 Agent 也可能使用远程模型</small>
      <p v-if="loading" role="status">
        {{ loading }}
      </p>
      <p v-else-if="error" role="alert" class="danger">
        {{ error }}
      </p>
      <template v-else-if="preview">
        <div v-if="count" class="toolbar">
          <Button v-if="count <= 50" variant="link" @click="selectAll">
            {{ selected.length === count ? '取消全选' : '全选' }}
          </Button>
          <small>已选 {{ selected.length }} / {{ count }}{{ count > 50 ? ' · 最多 50 条' : '' }}</small>
        </div>
        <div v-if="result" class="choices">
          <label v-for="(group, i) in result.proposals" :key="i">
            <Checkbox :model-value="selected.includes(i)" :aria-label="group.title" @update:model-value="toggle(i)" />
            <span>
              <strong>{{ group.title }}</strong>
              <small>{{ group.reason }}</small>
              <span v-for="n in group.sources" :key="n" class="source">
                <small v-if="preview.localTitles[n - 1] !== preview.inputs[n - 1].text">原事项 · {{ preview.localTitles[n - 1] }}</small>
                {{ preview.inputs[n - 1].project }} · {{ preview.inputs[n - 1].text }}
              </span>
            </span>
          </label>
          <p v-if="!count">
            没有可核对的建议，原有事项保持不变。
          </p>
        </div>
        <div v-else class="choices">
          <label v-for="entry in preview.inputs" :key="entry.index">
            <Checkbox :model-value="selected.includes(entry.index)" :disabled="selected.length >= 50 && !selected.includes(entry.index)" :aria-label="`选择来源 ${entry.index}`" @update:model-value="toggle(entry.index)" />
            <span>
              <small>{{ entry.project }} · {{ entry.kind }}</small>
              <span class="source">{{ entry.text }}</span>
            </span>
          </label>
          <p v-if="!count">
            暂无可整理的来源。仅显示已授权项目中今日尚未整理的独立提交和记录。
          </p>
        </div>
      </template>
      <div class="toolbar footer">
        <Button variant="outline" :disabled="!!loading && !!result" @click="close">
          关闭
        </Button>
        <Button v-if="error" @click="advance">
          重新预览
        </Button>
        <Button v-else-if="count" :disabled="!!loading || !selected.length" @click="advance">
          {{ result ? '应用所选建议' : '发送并分析' }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.assistant {
  width: min(620px, 94vw);
  max-height: 88dvh;
  overflow: auto;
  overflow-wrap: anywhere;
}
.choices {
  max-height: 46dvh;
  overflow: auto;
}
.choices label {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 4px;
  border-bottom: var(--hairline) solid var(--color-border);
  cursor: var(--cursor-interaction);
}
.choices label > span {
  min-width: 0;
}
.source,
small {
  display: block;
  line-height: 1.6;
}
.source {
  white-space: pre-wrap;
  margin-top: 4px;
}
small {
  color: var(--sub);
}
.footer {
  justify-content: flex-end;
}
</style>
