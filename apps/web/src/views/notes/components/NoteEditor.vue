<script setup lang="ts">
import type { Note } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, SelectField, Textarea } from '@/components/ui';
import SuggestionInput from '@/components/ui/SuggestionInput.vue';
import TimePicker from '@/components/ui/time-picker/TimePicker.vue';
import WorkspaceDate from '@/components/WorkspaceDate.vue';
import { noteCategories, noteProjects } from '@/views/notes/noteOptions';

const props = defineProps<{ busy: boolean }>();
const emit = defineEmits<{ save: [note: Note], cancel: [] }>();
const { state } = useApp();
const editing = defineModel<Note>();
const form = ref<HTMLFormElement>();
const valid = computed(() => !!editing.value?.text.trim() && !!editing.value.category.trim());
const projects = computed(() => noteProjects(state.projects));

watch(form, (el) => {
  if (!el)
    return;
  el.scrollIntoView({ block: 'nearest' });
  el.querySelector('textarea')?.focus({ preventScroll: true });
}, { flush: 'post' });

function submit() {
  if (!props.busy && editing.value && valid.value)
    emit('save', editing.value);
}
function shortcut(event: KeyboardEvent) {
  if (event.isComposing || event.repeat || props.busy)
    return;
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    form.value?.requestSubmit();
  }
  else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    emit('cancel');
  }
}
</script>

<template>
  <form v-if="editing" ref="form" class="editor" :inert="busy" @submit.prevent="submit">
    <header>
      <h2>{{ editing.id ? '编辑记录' : '新建记录' }}</h2>
      <small v-if="editing.text.length >= 9000">{{ editing.text.length.toLocaleString('en-US') }} / 10,000</small>
    </header>
    <Textarea
      v-model="editing.text"
      aria-label="记录内容"
      rows="3"
      required
      maxlength="10000"
      placeholder="今天完成了什么？"
      @keydown="shortcut"
    />
    <div class="fields">
      <div>日期<WorkspaceDate v-model="editing.date" label="记录日期" required /></div>
      <div>时间<TimePicker v-model="editing.time" required label="记录时间" /></div>
      <div>
        项目<SelectField
          v-model="editing.pid"
          aria-label="项目"
          :options="projects"
          placeholder="原项目已移除"
        />
      </div>
      <label>分类<SuggestionInput
        v-model="editing.category"
        :options="noteCategories"
        required
        maxlength="100"
      /></label>
    </div>
    <footer>
      <small>Ctrl / ⌘ + Enter 保存</small>
      <Button variant="outline" type="button" :disabled="busy" @click="emit('cancel')">
        取消
      </Button>
      <Button type="submit" :disabled="busy || !valid">
        {{ busy ? '保存中…' : '保存记录' }}
      </Button>
    </footer>
  </form>
</template>

<style scoped>
.editor {
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  margin-bottom: 20px;
  padding: 16px;
  background: var(--side);
  border: 1px solid var(--line);
  border-radius: 10px;
  scroll-margin-block: 16px;
}
header,
footer {
  display: flex;
  align-items: center;
  gap: 8px;
}
h2 {
  flex: 1;
  font-size: 14px;
}
small {
  color: var(--sub);
  font-size: 12px;
  margin-right: auto;
}
.editor textarea {
  padding: 10px 12px;
  font-size: 14px;
  line-height: 1.75;
  min-height: 80px;
  max-height: max(120px, 35vh);
  background: var(--paper);
}
.fields {
  display: grid;
  grid-template-columns: 146px 112px minmax(0, 1.5fr) minmax(0, 1fr);
  align-items: start;
  gap: 12px;
}
.fields > * {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 5px;
  font-size: 12px;
  color: var(--sub);
}
.fields :deep([role='combobox']) {
  min-width: 0;
  width: 100%;
  color: var(--ink);
}
footer {
  justify-content: flex-end;
}
@container (max-width: 585px) {
  .fields {
    grid-template-columns: minmax(140px, 1.2fr) minmax(112px, 1fr);
    gap: 8px 12px;
  }
}
@container (max-width: 335px) {
  footer small {
    display: none;
  }
}
@container (max-width: 270px) {
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-height: 710px) {
  .editor {
    padding: 12px;
    gap: 9px;
  }
  .editor textarea {
    height: 80px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .editor {
    animation: reveal 0.16s ease-out;
  }
  @keyframes reveal {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
}
</style>
