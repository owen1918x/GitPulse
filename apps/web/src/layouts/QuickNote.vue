<script setup lang="ts">
import { useEventListener, useNow } from '@vueuse/core';
import { formatInTimeZone } from 'date-fns-tz';
import { Activity, CornerDownLeft, FolderGit2, Tag } from 'lucide-vue-next';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, SelectField, Textarea } from '@/components/ui';
import { noteCategories, noteProjects } from '@/views/notes/noteOptions';
import { closePanel, events, surface } from './desktop';

const { state, post, notify, refresh } = useApp();
const project = ref('');
const category = ref('开发');
const text = ref('');
const busy = ref(false);
const now = useNow({ interval: 10000 });
const form = ref<HTMLFormElement>();
const options = computed(() => noteProjects(state.projects));
watch(options, (list) => {
  if (!list.some(p => p.value === project.value))
    project.value = '';
});
function focus() {
  form.value?.querySelector('textarea')?.focus();
}
onMounted(focus);
useEventListener(window, 'focus', focus);
async function save() {
  if (!text.value.trim() || busy.value)
    return;
  busy.value = true;
  try {
    const at = Date.now();
    await post('/notes/save', {
      id: '',
      pid: options.value.some(p => p.value === project.value) ? project.value : '',
      category: category.value,
      text: text.value.trim(),
      date: formatInTimeZone(at, state.config.zone, 'yyyy-MM-dd'),
      time: formatInTimeZone(at, state.config.zone, 'HH:mm'),
    });
    text.value = '';
    events.postMessage('note');
    if (surface === 'main') {
      void refresh().catch(e => notify(String(e), 'error'));
      notify('已保存工作记录');
    }
    await closePanel();
  }
  catch (e) {
    notify(String(e), 'error');
  }
  finally {
    busy.value = false;
    if (text.value)
      await nextTick(focus);
  }
}
function enter(event: KeyboardEvent) {
  if (event.isComposing || event.shiftKey || event.key !== 'Enter')
    return;
  event.preventDefault();
  if (!event.repeat)
    void save();
}
</script>

<template>
  <form ref="form" class="quick-note" @submit.prevent="save">
    <div class="toolbar title">
      <span class="pulse-logo"><Activity /></span>
      <h2>快速记录</h2>
      <time>今天 {{ formatInTimeZone(now, state.config.zone, 'HH:mm') }}</time>
      <div class="grow" />
      <Button
        type="button"
        variant="ghost"
        class="desktop-key"
        aria-label="关闭快速记录"
        :disabled="busy"
        @click="closePanel"
      >
        Esc
      </Button>
    </div>
    <Textarea
      v-model="text"
      maxlength="10000"
      autofocus
      aria-label="工作内容"
      :disabled="busy"
      placeholder="刚刚完成了什么？"
      @keydown="enter"
    />
    <div class="toolbar fields">
      <SelectField v-model="project" aria-label="项目" :options="options" :disabled="busy">
        <template #icon>
          <FolderGit2 />
        </template>
      </SelectField>
      <SelectField
        v-model="category"
        aria-label="分类"
        :disabled="busy"
        :options="noteCategories"
      >
        <template #icon>
          <Tag />
        </template>
      </SelectField>
      <span class="grow" />
      <span v-if="text.length >= 9000" :class="{ danger: text.length === 10000 }" role="status">
        剩余 {{ 10000 - text.length }} 字
      </span>
    </div>
    <div class="toolbar bottom">
      <span class="hint"><kbd class="desktop-key">Shift</kbd><kbd class="desktop-key">↵</kbd>换行</span>
      <div class="grow" />
      <Button type="submit" :disabled="busy || !text.trim()">
        {{ busy ? '保存中…' : '保存记录' }}<CornerDownLeft />
      </Button>
    </div>
  </form>
</template>

<style scoped>
.quick-note {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--raised);
  overflow: auto;
}
.toolbar {
  color: var(--sub);
  font-size: 12px;
  padding: 16px 20px;
  gap: 8px;
}
.title {
  -webkit-app-region: drag;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}
.title time {
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
}
.title .pulse-logo {
  width: 23px;
  height: 23px;
  border-radius: 6px;
}
.title .pulse-logo svg {
  width: 17px;
  height: 17px;
}
.title button {
  width: auto;
  min-height: 24px;
  padding-inline: 7px;
}
.toolbar button {
  -webkit-app-region: no-drag;
}
.toolbar h2 {
  color: var(--ink);
  font-size: 14px;
}
.hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.hint kbd {
  background: var(--raised);
  border-color: var(--edge);
}
.bottom {
  background: var(--side);
  border-top: 1px solid var(--line);
  padding: 10px 18px;
}
.quick-note textarea,
.quick-note textarea:focus {
  resize: none;
  border: none;
  border-radius: 0;
  box-shadow: none;
  padding: 12px 20px;
  flex: 1;
  min-height: 68px;
  font-size: 15px;
  background: var(--raised);
  caret-color: var(--blue);
  outline: none;
  line-height: 1.75;
}
.quick-note textarea:focus {
  box-shadow: inset 2px 0 var(--blue);
}
.fields {
  padding: 8px 18px 12px;
  gap: 6px;
}
.fields :deep(button[data-slot='select-trigger']) {
  width: auto;
  max-width: min(52%, 290px);
  min-width: 0;
  gap: 6px;
  height: 30px;
  min-height: 30px;
  padding-inline: 8px;
  font-size: 12px;
  font-weight: 400;
}
@media (max-width: 420px) {
  .fields,
  .bottom,
  .title {
    padding-inline: 12px;
  }
  .fields .grow {
    display: none;
  }
}
</style>
