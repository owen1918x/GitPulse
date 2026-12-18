<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
} from '@/components/ui';
import { activeQuestion, answer } from '@/services/dialog';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from './index';

const route = useRoute();
const question = ref(activeQuestion.value);
const open = ref(false);
const name = ref('');
const issue = computed(() => question.value?.validate?.(name.value.trim()) || '');
let opener: HTMLElement | null = null;
watch(
  activeQuestion,
  (value) => {
    open.value = !!value;
    if (value) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      question.value = value;
      name.value = value.initial ?? '';
    }
  },
  { flush: 'sync' },
);
watch(
  () => route.path,
  () => answer(),
  { flush: 'sync' },
);
onBeforeUnmount(() => answer());
function restore(event: Event) {
  event.preventDefault();
  if (!open.value && opener?.isConnected)
    opener.focus({ preventScroll: true });
}
function close(value: boolean) {
  if (!value)
    answer();
}
function submit() {
  if (!issue.value && name.value.trim())
    answer(name.value.trim());
}
</script>

<template>
  <template v-if="question">
    <AlertDialog v-if="question.initial === undefined" :open="open" @update:open="close">
      <AlertDialogContent class="question" @close-auto-focus="restore">
        <AlertDialogTitle>{{ question.title }}</AlertDialogTitle>
        <AlertDialogDescription class="description">
          {{ question.message }}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <Button :class="{ destructive: question.destructive }" @click="answer('yes')">
            {{
              question.action
            }}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <Dialog v-else :open="open" @update:open="close">
      <DialogContent class="question" :show-close="false" @close-auto-focus="restore">
        <DialogTitle class="text-lg">
          {{ question.title }}
        </DialogTitle>
        <DialogDescription class="sr-only">
          输入唯一的模板名称，然后按回车创建。
        </DialogDescription>
        <form @submit.prevent="submit">
          <label>{{ question.message
          }}<Input
            v-model="name"
            required
            :aria-invalid="!!issue"
            aria-describedby="template-name-error"
            @focus="($event.target as HTMLInputElement).select()"
          /></label>
          <div id="template-name-error" class="danger small" role="status">
            {{ issue }}
          </div>
          <AlertDialogFooter>
            <Button variant="outline" type="button" @click="answer()">
              取消
            </Button>
            <Button type="submit" :disabled="!!issue || !name.trim()">
              {{ question.action }}
            </Button>
          </AlertDialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </template>
</template>

<style scoped>
:global(.question) {
  width: min(424px, calc(100vw - 32px));
  max-height: 90dvh;
  overflow: auto;
  padding: 22px;
  gap: 12px;
  border-radius: 12px;
}
.description {
  white-space: pre-line;
  overflow-wrap: anywhere;
  font-size: 14px;
  line-height: 1.7;
  margin: 0 0 8px;
}
.destructive.primary {
  background: #bc3934;
  color: #fff;
  border-color: transparent;
}
.destructive.primary:not(:disabled):hover {
  background: #a22c28;
}
label {
  display: grid;
  gap: 7px;
}
#template-name-error {
  min-height: 25px;
  padding-top: 3px;
}
</style>
