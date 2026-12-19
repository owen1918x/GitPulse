<script setup lang="ts">
import { Check, Copy, FileCode2 } from 'lucide-vue-next';
import { ref, watch } from 'vue';
import { Button, SelectField, Textarea } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { useReports } from '../composables/useReports';
import MarkdownTools from './MarkdownTools.vue';
import ReportCoverage from './ReportCoverage.vue';

const { current, versions, busy, tab, copy, html, body, manual, compare, id, diff, changed, edit }
  = useReports();

const editor = ref<HTMLElement>();
watch([tab, id], () => {
  const scroller = editor.value?.closest('.split-body');
  if (scroller)
    scroller.scrollTop = 0;
}, { flush: 'post' });
function saveShortcut(event: KeyboardEvent) {
  if (event.isComposing || !(event.ctrlKey || event.metaKey))
    return;
  event.preventDefault();
  if (!event.repeat && changed.value && body.value.trim() && !busy.value)
    void edit();
}
</script>

<template>
  <section v-if="current" :key="current.id" ref="editor" class="content" @keydown.s="saveShortcut">
    <div class="toolbar editor-bar">
      <SelectionRail class="tab-strip" aria-label="报告视图">
        <Button
          v-for="t in ['预览', '编辑', '版本对比', '来源']"
          :key="t"
          :aria-pressed="tab === t"
          variant="outline"
          @click="tab = t"
        >
          {{ t }}
        </Button>
      </SelectionRail>
      <div class="grow" />
      <Button v-if="changed" title="保存为新版本 (Ctrl / ⌘ + S)" :disabled="busy || !body.trim()" @click="edit">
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
        </Button><Button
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
    <div :key="tab" class="read-view">
      <div class="toolbar meta">
        <span>V{{ current.version }} · {{ current.state }}</span>
        <span v-if="tab !== '预览' || !body.includes(current.title)">{{ current.filter.from }}{{ current.filter.to !== current.filter.from ? ` 至 ${current.filter.to}` : '' }}</span>
        <span class="grow" />
        <span v-if="changed" class="unsaved">未保存</span>
        <span v-else class="saved"><Check :size="14" />已保存到本地</span>
      </div>
      <ReportCoverage :current="current" />
      <!-- Markdown 已经 DOMPurify 白名单过滤。 -->
      <article v-if="tab === '预览'" class="paper" v-html="html" />
      <div v-else-if="tab === '编辑'" class="stack">
        <div class="editor-field">
          <div class="toolbar">
            <label for="report-body" class="grow">正文 · Markdown</label>
            <MarkdownTools />
          </div>
          <Textarea id="report-body" v-model="body" :disabled="busy" rows="14" />
        </div>
        <label class="editor-field">手动补充 <small>重新生成时可保留</small><Textarea
          v-model="manual"
          :disabled="busy"
          rows="4"
          placeholder="补充其他工作或说明"
        />
        </label>
      </div>
      <div v-else-if="tab === '版本对比'" class="stack">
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
          <pre class="diff"><span v-for="(part, i) in diff" :key="i" :class="{ added: part.added, removed: part.removed }">{{ part.value }}</span></pre>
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
  z-index: 2;
  background: var(--paper);
  border-bottom: 1px solid var(--line);
  padding: 6px clamp(10px, 4cqi, 28px);
  gap: 4px;
}
.tab-strip {
  border: 0;
  gap: clamp(10px, 3cqi, 20px);
}
.tab-strip > button {
  padding: 0 1px;
  min-height: 34px;
}
.copy-actions,
.saved {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--sub);
}
.copy-actions button {
  width: auto;
  padding-inline: 6px;
  gap: 5px;
  font-size: 12px;
  color: inherit;
}
@container report (max-width: 565px) {
  .copy-actions span {
    display: none;
  }
  .editor-bar:has(> button) .copy-actions {
    order: -1;
  }
  .editor-bar:has(> button) .tab-strip {
    order: -2;
  }
}
.read-view {
  max-width: 820px;
  margin: 0 auto;
  padding: clamp(16px, 4cqi, 30px) clamp(14px, 5cqi, 38px) 56px;
  overflow-wrap: anywhere;
}
.meta,
.editor-field small {
  font-size: 12px;
  color: var(--sub);
  font-weight: 400;
}
.meta {
  margin-bottom: 16px;
}
.unsaved {
  color: var(--blue);
}
.editor-field {
  min-width: 0;
  font-size: 13px;
}
.editor-field .toolbar {
  gap: 4px;
}
.editor-field .grow {
  min-width: max-content;
}
.editor-field textarea {
  display: block;
  width: 100%;
  margin-top: 6px;
  font:
    14px/1.8 'Cascadia Mono',
    Consolas,
    monospace;
  padding: 12px 14px;
  resize: vertical;
}
#report-body {
  height: clamp(210px, 35vh, 460px);
}
.content [role='combobox'] {
  max-width: 100%;
}
@media (prefers-reduced-motion: no-preference) {
  .read-view {
    animation: read-in 0.16s ease-out;
  }
  @keyframes read-in {
    from {
      opacity: 0.4;
      transform: translateY(3px);
    }
  }
}
.paper {
  font-size: 14px;
  line-height: 1.85;
  user-select: text;
}
.paper :deep(h1) {
  font-size: clamp(19px, 4cqi, 24px);
  line-height: 1.45;
  margin: 0 0 18px;
  font-weight: 650;
}
.paper :deep(h2) {
  font-size: 17px;
  margin: 24px 0 8px;
  line-height: 1.6;
  font-weight: 600;
}
.paper :deep(:is(h3, h4, h5)) {
  font-size: 15px;
  margin: 16px 0 6px;
  font-weight: 600;
}
.paper :deep(:is(ul, ol)) {
  list-style: disc;
  padding-left: 1.45em;
}
.paper :deep(ol) {
  list-style: decimal;
}
.paper :deep(li::marker) {
  color: var(--sub);
}
.paper :deep(li + li) {
  margin-top: 4px;
}
.paper :deep(p) {
  margin-bottom: 10px;
}
.paper :deep(blockquote) {
  margin: 12px 0;
  padding-left: 14px;
  border-left: 2px solid var(--edge);
  color: var(--sub);
}
.paper :deep(hr) {
  border-color: var(--line);
  margin: 22px 0;
}
.paper :deep(table) {
  display: block;
  overflow-x: auto;
  border-collapse: collapse;
  font-size: 13px;
}
.paper :deep(:is(th, td)) {
  font-variant-numeric: tabular-nums;
  border-bottom: 1px solid var(--line);
  padding: 6px 10px;
  text-align: left;
  min-width: 6em;
}
.paper :deep(th) {
  background: var(--side);
}
.paper :deep(code) {
  font-size: 0.92em;
  border-radius: 4px;
  background: var(--soft);
  padding: 2px 4px;
}
.read-view :deep(pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow: auto;
  padding: 14px;
  background: var(--side);
  font-size: 13px;
  line-height: 1.8;
  user-select: text;
}
.paper :deep(pre code) {
  padding: 0;
  background: transparent;
}
.references {
  font-size: 13px;
  user-select: text;
}
.references li {
  padding: 9px 0;
  border-bottom: 1px solid var(--hairline);
}
.added {
  color: var(--green);
  background: color-mix(in srgb, var(--green) 9%, transparent);
}
.removed {
  color: var(--red);
  background: color-mix(in srgb, var(--red) 9%, transparent);
  text-decoration: line-through;
}
</style>
