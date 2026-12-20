<script setup lang="ts">
import { Check, Copy, FileCode2 } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import FileDiffViewer from '@/components/editor/FileDiffViewer.vue';
import LiveMarkdownEditor from '@/components/editor/LiveMarkdownEditor.vue';
import MarkdownReadonlyView from '@/components/editor/MarkdownReadonlyView.vue';
import { Button, SegmentedControl, SelectField } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import { useReports } from '../composables/useReports';
import DailyUpdate from './DailyUpdate.vue';
import ProgressCopy from './ProgressCopy.vue';
import ReportCoverage from './ReportCoverage.vue';

const { current, versions, busy, tab, copy, body, manual, compare, id, changed, edit }
  = useReports();

const editor = ref<HTMLElement>();
const bodyView = ref<'preview' | 'source' | 'split'>('preview');

const bodyEditor = ref<InstanceType<typeof LiveMarkdownEditor>>();
const anchors = { preview: 0, source: 0, split: 0 };

watch(id, () => {
  anchors.preview = anchors.source = anchors.split = 0;
});

watch(bodyView, async (mode, previous) => {
  const instance = bodyEditor.value;
  if (!instance)
    return;
  anchors[previous] = instance.topPosition() ?? 0;
  await nextTick();
  if (bodyEditor.value === instance && bodyView.value === mode)
    instance.scrollToPosition(anchors[mode]);
});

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
  if (event.defaultPrevented || event.isComposing || !(event.ctrlKey || event.metaKey))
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

    <div class="read-view" :class="{ wide: section === '版本对比' || bodyView === 'split' }">
      <div class="toolbar meta">
        <span>V{{ current.version }} · {{ current.state }}</span>
        <span>{{ current.filter.from }}{{ current.filter.to !== current.filter.from ? ` 至 ${current.filter.to}` : '' }}</span>
        <span class="grow" />
        <ProgressCopy v-if="current.progressStart && section === '正文'" :report="current" :body="body" :manual="manual" :busy="busy" />
        <span v-if="changed" class="unsaved">未保存</span>
        <span v-else class="saved"><Check :size="14" />已保存到本地</span>
      </div>
      <ReportCoverage :current="current" />
      <DailyUpdate v-if="current.kind === '日报'" :key="current.id" />

      <article v-show="section === '正文'" class="report-body-wrap">
        <div :class="{ 'split-surface': bodyView === 'split' }">
          <div class="live-surface">
            <LiveMarkdownEditor
              ref="bodyEditor"
              v-model="body"
              preset="full"
              content-id="report-body"
              :source="bodyView !== 'preview'"
              :read-only="busy"
              :aria-label="bodyView === 'preview' ? '报告正文' : '报告 Markdown 源码'"
              placeholder="直接编写工作报告 Markdown…"
              @save="saveNow"
            />
          </div>
          <div v-show="bodyView === 'split'" class="split-preview scrollbar-on-hover">
            <MarkdownReadonlyView v-if="bodyView === 'split'" :content="fullCurrentMarkdown" variant="full" />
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

      <div v-if="section === '版本对比'" class="stack">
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

      <div v-else-if="section === '来源'" class="stack">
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
  border-bottom: var(--hairline) solid var(--color-border);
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
.live-surface,
.split-preview {
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface);
  min-width: 0;
  height: clamp(300px, 58vh, 780px);
}
.live-surface {
  overflow: hidden;
}
.split-surface {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px;
  min-width: 0;
}
.split-preview {
  overflow: auto;
}
.manual-card {
  padding: 10px 14px;
  border-radius: var(--radius-xl);
  border: var(--hairline) solid var(--color-border);
  background: var(--color-token-bg-fog);
}
.report-diff-box {
  border: var(--hairline) solid var(--color-border);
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
@container report (width < 680px) {
  .copy-actions {
    margin-left: auto;
  }
  .editor-bar {
    gap: 6px;
  }
}
@container report (450px <= width < 680px) {
  .copy-actions span {
    display: none;
  }
}
@container report (width < 620px) {
  .split-surface {
    grid-template-columns: 1fr;
  }
}
</style>
