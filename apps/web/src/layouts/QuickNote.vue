<script setup lang="ts">
import { useEventListener, useNow } from '@vueuse/core';
import { formatInTimeZone } from 'date-fns-tz';
import { Activity, CornerDownLeft, FolderGit2, Tag } from 'lucide-vue-next';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, SelectField } from '@/components/ui';
import LiveMarkdownEditor from '@/components/workspace/LiveMarkdownEditor.vue';
import { noteCategories, noteProjects } from '@/views/notes/noteOptions';
import { closePanel, events, surface } from './desktop';

const { state, post, notify, refresh } = useApp();
const project = ref('');
const category = ref('开发');
const text = ref('');
const busy = ref(false);
const now = useNow({ interval: 10000 });
const editorRef = ref<InstanceType<typeof LiveMarkdownEditor>>();
const options = computed(() => noteProjects(state.projects));

watch(options, (list) => {
  if (!list.some(p => p.value === project.value))
    project.value = '';
});

function focus() {
  editorRef.value?.focus();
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
</script>

<template>
  <form class="quick-note" @submit.prevent="save">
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

    <div class="editor-wrap">
      <LiveMarkdownEditor
        ref="editorRef"
        v-model="text"
        preset="compact"
        :read-only="busy"
        :max-length="10000"
        :submit-on-enter="true"
        :projects="options"
        aria-label="工作内容"
        placeholder="刚刚完成了什么？支持 Markdown 与 @ 选项目…"
        @save="save"
        @cancel="closePanel"
        @select-project="project = $event"
      />
    </div>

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
      <span class="hint"><kbd class="desktop-key">Shift</kbd><kbd class="desktop-key">↵</kbd>换行 · <kbd class="desktop-key">@</kbd>关联项目</span>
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
  background: var(--color-surface-elevated-secondary);
  overflow: hidden;
}
.toolbar {
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  padding: 12px 18px;
  gap: 8px;
  flex-shrink: 0;
}
.title {
  -webkit-app-region: drag;
  padding: 12px 18px;
  border-bottom: var(--border-hairline-width) solid var(--color-border);
}
.title time {
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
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
  color: var(--color-text);
  font-size: var(--text-base);
  margin: 0;
}
.editor-wrap {
  flex: 1;
  min-height: 0;
  padding: 8px 16px 4px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.editor-wrap :deep(.live-md-root.preset-compact) {
  flex: 1;
  box-shadow: none;
  background: transparent;
}
.editor-wrap :deep(.live-md-host) {
  max-height: none;
}
.hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.bottom {
  background: var(--color-token-bg-fog);
  border-top: var(--border-hairline-width) solid var(--color-border);
  padding: 10px 18px;
}
.fields {
  padding: 6px 18px 10px;
  gap: 6px;
}
.fields :deep(button[data-slot='select-trigger']) {
  width: auto;
  max-width: min(52%, 290px);
  min-width: 0;
  gap: 6px;
  height: 28px;
  min-height: 28px;
  padding-inline: 8px;
  font-size: var(--text-xs);
  font-weight: var(--font-ui-weight);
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
