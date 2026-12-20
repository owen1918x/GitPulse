<script setup lang="ts">
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Textarea,
} from '@/components/ui';
import { shakeDialog } from '@/utils/shake';

const { state, save, notify } = useApp();
const rules = ref<string>();
const saving = ref(false);
const failed = ref(false);
const count = computed(() => rules.value?.split('\n').filter(line => line.trim()).length ?? 0);
let trigger: HTMLElement | undefined;
function open() {
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  failed.value = false;
  rules.value = state.config.bots;
}
function restore(event: Event) {
  if (trigger?.isConnected) {
    event.preventDefault();
    trigger.focus({ preventScroll: true });
  }
}
function close() {
  if (!saving.value)
    rules.value = undefined;
}
async function ruleSave() {
  if (rules.value === undefined || saving.value)
    return;
  const previous = state.config.bots;
  saving.value = true;
  failed.value = false;
  try {
    state.config.bots = rules.value;
    await save();
    rules.value = undefined;
    notify('已保存自动化识别规则');
  }
  catch {
    state.config.bots = previous;
    failed.value = true;
    shakeDialog();
  }
  finally {
    saving.value = false;
  }
}
defineExpose({ open });
</script>

<template>
  <Dialog :open="rules !== undefined" @update:open="value => !value && close()">
    <DialogContent class="form-dialog" :show-close="!saving" @pointer-down-outside.prevent @close-auto-focus="restore">
      <template #header>
        <DialogTitle>自动化身份识别规则</DialogTitle>
        <DialogDescription>
          按 Git 作者名或邮箱匹配。手动设置的身份优先。
        </DialogDescription>
      </template>
      <div class="editor">
        <div class="caption">
          <label for="automation-rules">匹配规则</label>
          <small>{{ count }} 条</small>
        </div>
        <Textarea
          id="automation-rules"
          v-model="rules"
          :disabled="saving"
          rows="7"
          spellcheck="false"
          placeholder="dependabot*"
          aria-describedby="automation-hint"
        />
        <small id="automation-hint">
          每行一条，<code>*</code> 匹配任意字符。例如 <code>dependabot*</code>。
        </small>
      </div>
      <small v-if="failed" class="danger" role="alert">保存失败，已保留输入，请重试。</small>
      <small v-else class="muted">{{ count ? '自动化提交默认不计入人员贡献。' : '清空后将停止按规则识别自动化身份。' }}</small>
      <template #footer>
        <Button variant="outline" :disabled="saving" @click="close">
          取消
        </Button>
        <Button :disabled="saving" @click="ruleSave">
          {{ saving ? '保存中…' : count ? '保存规则' : '清空规则' }}
        </Button>
      </template>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.editor {
  display: grid;
  gap: 8px;
}
.caption {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.editor small {
  color: var(--sub);
  font-size: 12px;
}
.editor textarea {
  font: 13px/1.75 var(--font-mono);
  padding: 10px 12px;
  resize: vertical;
  min-height: 120px;
}
</style>
