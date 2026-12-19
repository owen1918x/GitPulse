<script setup lang="ts">
import { Check, Copy, FileCode2 } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { Button, SegmentedControl, SelectField } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import FileDiffViewer from '@/components/workspace/FileDiffViewer.vue';
import LiveMarkdownEditor from '@/components/workspace/LiveMarkdownEditor.vue';
import MarkdownReadonlyView from '@/components/workspace/MarkdownReadonlyView.vue';
import { useReports } from '../composables/useReports';
import ReportCoverage from './ReportCoverage.vue';

const { current, versions, busy, tab, copy, body, manual, compare, id, changed, edit }
  = useReports();

const editor = ref<HTMLElement>();
const bodyView = ref<'preview' | 'source' | 'split'>('preview');

const section = computed<'正文' | '版本对比' | '来源'>({
  get() {
    if (tab.value === '版本对比' || tab.value === '来源')
      return tab.value;
    return '正文';
  },
  set(next) {
    tab.value = next === '正文' ? '预览' : next;
  },
});

const sectionOptions = [
  { label: '正文', value: '正文' as const },
  { label: '版本对比', value: '版本对比' as const },
  { label: '来源', value: '来源' as const },
];

const bodyModeOptions = [
  { label: '实时预览', value: 'preview' as const },
  { label: '源码', value: 'source' as const },
  { label: '分屏', value: 'split' as const },
];

const fullCurrentMarkdown = computed(() =>
  [body.value, manual.value].filter(Boolean).join('\n\n'),
);

const compareOldMarkdown = computed(() => {
  const prev = versions.value.find(v => v.id === compare.value);
  return prev ? [prev.body, prev.manual].filter(Boolean).join('\n\n') : '';
});

watch([section, id], () => {
  const scroller = editor.value?.closest('.split-body');
  if (scroller)
    scroller.scrollTop = 0;
}, { flush: 'post' });

function saveNow() {
  if (changed.value && body.value.trim() && !busy.value)
    void edit();
}

function saveShortcut(event: KeyboardEvent) {
  if (event.isComposing || !(event.ctrlKey || event.metaKey))
    return;
  event.preventDefault();
  if (!event.repeat)
    saveNow();
}
</script>

<template>
  <section v-if="current" :key="current.id" ref="editor" class="content" @keydown.s="saveShortcut">
    <div class="toolbar editor-bar">
      <SegmentedControl v-model="section" :options="sectionOptions" aria-label="报告视图" />
      <SegmentedControl
        v-if="section === '正文'"
        v-model="bodyView"
        :options="bodyModeOptions"
        aria-label="正文编辑模式"
      />
      <div class="grow" />
      <Button v-if="changed" title="保存为新版本 (Ctrl / ⌘ + S)" :disabled="busy || !body.trim()" @click="saveNow">
        保存为新版本
      </Button>
      <div class="copy-actions">
        <Button
          variant="ghost"
          title="复制纯文本"
          aria-label="纯文本"
          :disabled="busy"
          @click="copy(true)"
        >
          <Copy :size="15" /><span>纯文本</span>
        </Button>
        <Button
          variant="ghost"
          title="复制 Markdown"
          aria-label="复制 Markdown"
          :disabled="busy"
          @click="copy()"
        >
          <FileCode2 :size="15" /><span>Markdown</span>
        </Button>
      </div>
    </div>

    <div :key="section" class="read-view" :class="{ wide: section === '版本对比' || bodyView === 'split' }">
      <div class="toolbar meta">
        <span>V{{ current.version }} · {{ current.state }}</span>
        <span>{{ current.filter.from }}{{ current.filter.to !== current.filter.from ? ` 至 ${current.filter.to}` : '' }}</span>
        <span class="grow" />
        <span v-if="changed" class="unsaved">未保存</span>
        <span v-else class="saved"><Check :size="14" />已保存到本地</span>
      </div>
      <ReportCoverage :current="current" />

      <article v-if="section === '正文'" class="report-body-wrap">
        <div v-if="bodyView === 'preview'" class="live-surface">
          <LiveMarkdownEditor
            v-model="body"
            preset="full"
            content-id="report-body"
            :read-only="busy"
            aria-label="报告正文"
            placeholder="直接编写工作报告 Markdown…"
            @save="saveNow"
          />
        </div>
        <div v-else-if="bodyView === 'source'" class="source-surface">
          <textarea
            id="report-body"
            v-model="body"
            class="source-textarea"
            :disabled="busy"
            aria-label="报告 Markdown 源码"
          />
        </div>
        <div v-else class="split-surface">
          <textarea
            id="report-body"
            v-model="body"
            class="source-textarea"
            :disabled="busy"
            aria-label="报告 Markdown 源码"
          />
          <div class="split-preview scrollbar-on-hover">
            <MarkdownReadonlyView :content="fullCurrentMarkdown" variant="full" />
          </div>
        </div>

        <div class="manual-card">
          <Disclosure :default-open="!!manual.trim()">
            <template #title>
              手动补充 <small class="muted">（重新生成报告时自动保留）</small>
            </template>
            <LiveMarkdownEditor
              v-model="manual"
              preset="compact"
              :read-only="busy"
              aria-label="手动补充"
              placeholder="补充其他未提交的工作或说明…"
              @save="saveNow"
            />
          </Disclosure>
        </div>
      </article>

      <div v-else-if="section === '版本对比'" class="stack">
        <template v-if="versions.length > 1">
          <label class="toolbar">与以下版本比较<SelectField
            v-model="compare"
            aria-label="与以下版本比较"
            :options="
              versions
                .filter(v => v.id !== id)
                .map(r => ({ label: `V${r.version} · ${r.state}`, value: r.id }))
            "
          /></label>
          <div class="report-diff-box">
            <FileDiffViewer
              :old-content="compareOldMarkdown"
              :new-content="fullCurrentMarkdown"
              :filename="`${current.title || 'report'}.md`"
            />
          </div>
        </template>
        <p v-else class="muted">
          保存第二个版本后即可对比。
        </p>
      </div>

      <div v-else class="stack">
        <Disclosure>
          <template #title>
            生成范围及统计规则
          </template>
          <pre>{{
            JSON.stringify({ filter: current.filter, rules: JSON.parse(current.rules) }, null, 2)
          }}</pre>
        </Disclosure>
        <strong>原始提交与工作记录 · {{ current.refs.length }}</strong>
        <ul v-if="current.refs.length" class="references">
          <li v-for="(source, i) in current.refs" :key="i">
            {{ source }}
          </li>
        </ul>
        <p v-else class="muted">
          暂无关联记录
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.content {
  min-width: 0;
  container: report / inline-size;
}
.editor-bar {
  position: sticky;
  top: 0;
  z-index: 4;
  background: var(--color-surface);
  border-bottom: var(--border-hairline-width) solid var(--color-border);
  padding: 8px clamp(12px, 3cqi, 24px);
  gap: 8px;
}
.copy-actions,
.saved {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-text-secondary);
}
.copy-actions button {
  width: auto;
  padding-inline: 8px;
  gap: 5px;
  font-size: var(--text-xs);
  color: inherit;
}
.read-view {
  max-width: 860px;
  margin: 0 auto;
  padding: 18px clamp(14px, 4cqi, 32px) 56px;
  overflow-wrap: anywhere;
}
.read-view.wide {
  max-width: 1180px;
}
.meta {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  margin-bottom: 14px;
}
.unsaved {
  color: var(--color-text-info);
  font-weight: var(--font-weight-medium);
}
.report-body-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.live-surface {
  border: var(--border-hairline-width) solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface);
  min-height: 320px;
  overflow: hidden;
}
.source-surface {
  display: flex;
  flex-direction: column;
}
.source-textarea {
  width: 100%;
  min-height: 360px;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.75;
  padding: 14px 16px;
  border-radius: var(--radius-xl);
}
.split-surface {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px;
  min-height: 380px;
}
.split-preview {
  border: var(--border-hairline-width) solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface);
  max-height: 62vh;
  overflow: auto;
}
.manual-card {
  padding: 10px 14px;
  border-radius: var(--radius-xl);
  border: var(--border-hairline-width) solid var(--color-border);
  background: var(--color-token-bg-fog);
}
.report-diff-box {
  border: var(--border-hairline-width) solid var(--color-border);
  border-radius: var(--radius-xl);
  overflow: hidden;
  min-height: 280px;
}
.references {
  padding-left: 20px;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.8;
}
@media (max-width: 820px) {
  .split-surface {
    grid-template-columns: 1fr;
  }
}
</style>
