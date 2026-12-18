<script setup lang="ts">
import { useEventListener, useNow } from '@vueuse/core';
import { formatInTimeZone } from 'date-fns-tz';
import { Activity, Clock3, CornerDownLeft, Tag } from 'lucide-vue-next';
import { computed, onMounted, ref } from 'vue';
import { useApp } from '@/client';
import { Button, SelectField, Textarea } from '@/components/ui';
import { closePanel, events, surface } from './desktop';

const { state, post, notify, refresh } = useApp();
const project = ref('');
const category = ref('开发');
const text = ref('');
const busy = ref(false);
const now = useNow({ interval: 10000 });
const form = ref<HTMLFormElement>();
const options = computed(() => [
  { label: '不关联项目', value: '' },
  ...state.projects.map(p => ({ label: p.name, value: p.id })),
]);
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
      void refresh();
      notify('已保存工作记录');
    }
    await closePanel();
  }
  catch (e) {
    notify(String(e), 'error');
  }
  finally {
    busy.value = false;
  }
}
function enter(event: KeyboardEvent) {
  if (event.isComposing || event.shiftKey || event.key !== 'Enter')
    return;
  event.preventDefault();
  void save();
}
</script>

<template>
  <form ref="form" class="quick-note" @submit.prevent="save">
    <div class="toolbar">
      <span class="pulse-logo"><Activity /></span>
      <h2>快速记录</h2>
      <div class="grow" />
      <Clock3 :size="14" />今天 {{ formatInTimeZone(now, state.config.zone, 'HH:mm')
      }}<Button
        type="button"
        variant="ghost"
        class="desktop-key"
        aria-label="关闭快速记录"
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
      <SelectField v-model="project" aria-label="项目" :options="options">
        <template #icon>
          <i
            :style="{
              background: state.projects.find(p => p.id === project)?.color || 'var(--weak)',
            }"
          />
        </template>
      </SelectField>
      <SelectField
        v-model="category"
        aria-label="分类"
        :options="['开发', '评审', '调研', '会议', '文档', '问题排查', '协作', '其他']"
      >
        <template #icon>
          <Tag />
        </template>
      </SelectField>
      <span class="grow" />{{ text.length.toLocaleString() }} / 10,000
    </div>
    <div class="toolbar bottom">
      <kbd class="desktop-key">Shift</kbd><kbd class="desktop-key">↵</kbd>换行
      <div class="grow" />
      <Button type="submit" :disabled="busy || !text.trim()">
        保存记录<CornerDownLeft />
      </Button>
    </div>
  </form>
</template>

<style scoped>
.quick-note {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 300px;
}
.toolbar {
  color: var(--sub);
  font-size: 12px;
  padding: 16px 20px;
  gap: 8px;
}
.toolbar:first-child {
  -webkit-app-region: drag;
  padding-bottom: 4px;
}
.toolbar button {
  -webkit-app-region: no-drag;
}
.toolbar h2 {
  color: var(--ink);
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
  box-shadow: none;
  padding: 15px 22px;
  flex: 1;
  font-size: 16px;
  line-height: 1.8;
}
.fields :deep(button) {
  width: auto;
  max-width: 45%;
  gap: 8px;
}
.fields i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
</style>
