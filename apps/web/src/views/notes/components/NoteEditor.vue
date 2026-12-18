<script setup lang="ts">
import type { Note } from '@gitpulse/shared';
import { useApp } from '@/client';
import { Button, SelectField, Textarea } from '@/components/ui';
import SuggestionInput from '@/components/ui/SuggestionInput.vue';
import TimePicker from '@/components/ui/time-picker/TimePicker.vue';
import WorkspaceDate from '@/components/WorkspaceDate.vue';

defineProps<{ busy: boolean }>();
const emit = defineEmits<{ save: [note: Note], cancel: [] }>();
const { state } = useApp();
const editing = defineModel<Note>();
</script>

<template>
  <form v-if="editing" class="panel editor" :inert="busy" @submit.prevent="emit('save', editing)">
    <div class="toolbar">
      <div class="note-time">
        日期<WorkspaceDate v-model="editing.date" label="记录日期" required />
      </div>
      <div class="note-time">
        时间<TimePicker v-model="editing.time" required label="记录时间" />
      </div>
      <label>项目<SelectField
        v-model="editing.pid"
        aria-label="项目"
        :options="[
          { label: '不关联项目', value: '' },
          ...state.projects.map(p => ({ label: p.name, value: p.id })),
        ]"
      /></label>
      <label>分类<SuggestionInput
        v-model="editing.category"
        :options="['开发', '评审', '调研', '会议', '问题排查', '协作', '其他']"
        required
        maxlength="100"
      /></label>
    </div>
    <Textarea
      v-model="editing.text"
      autofocus
      aria-label="记录内容"
      rows="3"
      required
      maxlength="10000"
      placeholder="今天完成了什么？可以记录评审结论、会议行动项或排查结果。"
      @keydown.ctrl.enter.prevent="($event.target as HTMLTextAreaElement).form?.requestSubmit()"
      @keydown.meta.enter.prevent="($event.target as HTMLTextAreaElement).form?.requestSubmit()"
    />
    <div class="toolbar">
      <small class="muted grow">{{ editing.text.length }} / 10,000 · Ctrl / ⌘ + Enter 保存</small><Button :disabled="busy || !editing.text.trim()">
        保存记录
      </Button><Button variant="outline" type="button" :disabled="busy" @click="emit('cancel')">
        取消
      </Button>
    </div>
  </form>
</template>

<style scoped>
.editor {
  display: grid;
  gap: 16px;
  margin-bottom: 22px;
  background: var(--side);
  box-shadow: none;
}
.editor label,
.note-time {
  display: grid;
  gap: 5px;
  flex: 1;
  min-width: min(143px, 100%);
  font-size: 12px;
  color: var(--sub);
}
.editor label :is(input, [role='combobox']) {
  width: 100%;
  min-width: 0;
  color: var(--ink);
}
.editor textarea {
  line-height: 1.8;
  padding: 11px 14px;
  font-size: 14px;
}
@media (prefers-reduced-motion: no-preference) {
  .editor {
    animation: reveal 0.2s ease-out;
  }
  @keyframes reveal {
    from {
      opacity: 0;
      transform: translateY(-5px);
    }
  }
}
</style>
