<script setup lang="ts">
import { ref } from 'vue';
import { useApp } from '@/client';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Textarea,
} from '@/components/ui';

const { state, save, notify } = useApp();
const rules = ref<string>();
function open() {
  rules.value = state.config.bots;
}
async function ruleSave() {
  state.config.bots = rules.value || '';
  await save();
  rules.value = undefined;
  notify('已保存自动化识别规则');
}
defineExpose({ open });
</script>

<template>
  <Dialog
    :open="rules !== undefined"
    @update:open="
      value => {
        if (!value) rules = undefined;
      }
    "
  >
    <DialogContent class="stack">
      <DialogTitle>自动化身份识别规则</DialogTitle>
      <DialogDescription>
        逐行填写名称或邮箱匹配规则，星号可匹配任意字符。已手动设置的身份优先。自动化提交默认从人员贡献中排除。
      </DialogDescription>
      <Textarea v-model="rules" rows="7" placeholder="dependabot*" />
      <div class="toolbar">
        <span class="grow" /><Button variant="outline" @click="rules = undefined">
          取消
        </Button><Button @click="ruleSave">
          保存规则
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
