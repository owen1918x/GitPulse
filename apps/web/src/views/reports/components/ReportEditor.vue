<script setup lang="ts">
import { Clipboard, CloudCheck, Copy } from 'lucide-vue-next';
import { Button, SelectField, Textarea } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { useReports } from '../composables/useReports';
import MarkdownTools from './MarkdownTools.vue';

const { current, versions, busy, tab, copy, html, body, manual, compare, id, diff, changed, edit }
  = useReports();
</script>

<template>
  <section v-if="current" :key="current.id" class="content">
    <div v-if="current.status !== '完整' || current.warnings.length" class="notice">
      {{ current.status }} · {{ current.warnings.join('；') }}
    </div>
    <div class="toolbar editor-bar">
      <SelectionRail class="segment" aria-label="报告视图">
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
      <Button v-if="changed" :disabled="busy || !body.trim()" @click="edit">
        保存为新版本
      </Button>
      <Button
        variant="ghost"
        title="复制纯文本"
        aria-label="纯文本"
        :disabled="busy"
        @click="copy(true)"
      >
        <Copy :size="14" />
      </Button><Button
        variant="ghost"
        title="复制 Markdown"
        aria-label="复制 Markdown"
        :disabled="busy"
        @click="copy()"
      >
        <Clipboard :size="14" />
      </Button>
    </div>
    <div :key="tab" class="read-view">
      <div class="toolbar meta">
        <span class="pill">{{ current.state }}</span>{{ current.filter.from
        }}<span v-if="current.filter.to !== current.filter.from">– {{ current.filter.to }}</span>
        <div class="grow" />
        <CloudCheck :size="14" />{{ changed ? '未保存' : '已保存到本地' }}
      </div>
      <!-- Markdown 已经 DOMPurify 白名单过滤。 -->
      <article v-if="tab === '预览'" class="paper" v-html="html" />
      <div v-else-if="tab === '编辑'" class="stack">
        <MarkdownTools /><label>正文 · Markdown<Textarea id="report-body" v-model="body" :disabled="busy" rows="14" /></label>
        <label>手动补充 · 可在重新生成时保留<Textarea
          v-model="manual"
          :disabled="busy"
          rows="4"
          placeholder="补充其他工作或说明"
        />
        </label>
      </div>
      <div v-else-if="tab === '版本对比'" class="stack">
        <template v-if="versions.length > 1">
          <label>与以下版本比较<SelectField
            v-model="compare"
            aria-label="与以下版本比较"
            :options="
              versions
                .filter(v => v.id !== id)
                .map(r => ({ label: `V${r.version} · ${r.state}`, value: r.id }))
            "
          /></label>
          <pre><span v-for="(part, i) in diff" :key="i" :class="{ added: part.added, removed: part.removed }">{{ part.value }}</span></pre>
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
        <pre>{{ current.refs.join('\n') || '暂无关联记录' }}</pre>
      </div>
    </div>
  </section>
</template>

<style scoped>
.meta {
  font-size: 12px;
  color: var(--sub);
  margin-bottom: 8px;
}
.editor-bar {
  border-bottom: 1px solid var(--line);
  padding: 10px 16px;
  gap: 4px;
}
.paper :deep(p),
.paper :deep(li) {
  font-size: 14px;
  line-height: 1.9;
}
.content {
  min-width: 0;
}
.read-view {
  min-width: 0;
  padding: 26px 7%;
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
  padding: 8px 0;
  overflow-wrap: anywhere;
  line-height: 1.8;
  overflow: auto;
}
.paper :deep(h1) {
  font-size: 26px;
  line-height: 1.5;
  margin-bottom: 12px;
}
.paper :deep(h2) {
  font-size: 18px;
  margin: 20px 0 6px;
}
.paper :deep(ul) {
  list-style: disc;
  padding-left: 22px;
}
.paper :deep(ol) {
  list-style: decimal;
  padding-left: 22px;
}
.paper :deep(p) {
  margin-bottom: 10px;
}
.added {
  background: #0fbd8130;
}
.removed {
  background: #ef444430;
  text-decoration: line-through;
}
</style>
