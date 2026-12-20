<script setup lang="ts">
import { TriangleAlert } from 'lucide-vue-next';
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
import { shakeDialog } from '@/utils/shake';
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
function rejectEnter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229)
    return;
  if (event.target instanceof HTMLInputElement && (issue.value || !name.value.trim()))
    shakeDialog();
}
</script>

<template>
  <template v-if="question">
    <AlertDialog v-if="question.initial === undefined" :open="open" @update:open="close">
      <AlertDialogContent class="question" @close-auto-focus="restore">
        <AlertDialogTitle class="question-title">
          <TriangleAlert v-if="question.destructive" :size="19" class="danger" aria-hidden="true" />
          {{ question.title }}
        </AlertDialogTitle>
        <AlertDialogDescription class="description">
          {{ question.message }}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <Button :tone="question.destructive ? 'danger' : 'neutral'" @click="answer('yes')">
            {{
              question.action
            }}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <Dialog v-else :open="open" @update:open="close">
      <DialogContent class="question" :show-close="false" @close-auto-focus="restore">
        <DialogTitle class="question-title">
          {{ question.title }}
        </DialogTitle>
        <DialogDescription class="sr-only">
          输入唯一的模板名称，然后按回车创建。
        </DialogDescription>
        <form @submit.prevent="submit" @keydown.enter="rejectEnter">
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
  --dialog-inset: 22px;
  width: min(432px, calc(100vw - 32px));
  padding: 0;
  gap: 0;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
}
.question-title {
  display: flex;
  gap: 10px;
  align-items: center;
  overflow-wrap: anywhere;
  padding: 21px var(--dialog-inset) 0;
}
.description {
  white-space: pre-line;
  overflow-wrap: anywhere;
  text-wrap: balance;
  color: var(--sub);
  font-size: 14px;
  line-height: 1.7;
  padding: 0 var(--dialog-inset);
  margin: 10px 0 21px;
  max-height: 45dvh;
  overflow: auto;
}
label {
  display: grid;
  gap: 7px;
  padding: 14px var(--dialog-inset) 0;
}
#template-name-error {
  min-height: 25px;
  padding: 3px var(--dialog-inset) 7px;
}
</style>
