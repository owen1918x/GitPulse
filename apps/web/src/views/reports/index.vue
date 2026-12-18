<script setup lang="ts">
import { Download, FileText, Plus, Settings2 } from 'lucide-vue-next';
import { Button, Input, SelectField } from '@/components/ui';
import DetailSplit from '@/layouts/DetailSplit.vue';
import GenerateForm from './components/GenerateForm.vue';

import ReportDetails from './components/ReportDetails.vue';
import ReportEditor from './components/ReportEditor.vue';
import SlackReview from './components/SlackReview.vue';
import SlackSettings from './components/SlackSettings.vue';
import { provideReports } from './composables/useReports';

const {
  file,
  changed,
  download,
  status,
  slack,
  busy,
  generate,
  panel,
  review,
  current,
  query,
  recent,
  open,
} = provideReports();
</script>

<template>
  <section class="reports desktop-page">
    <div class="page-head">
      <h1>工作报告</h1>

      <div class="grow" />
      <Button variant="outline" :disabled="busy" @click="slack">
        <Settings2 :size="15" /> Slack
      </Button>
      <template v-if="current && !panel">
        <SelectField
          v-model="file"
          :disabled="busy"
          aria-label="文件类型"
          :options="[
            { label: 'Markdown', value: 'md' },
            { label: 'Word', value: 'docx' },
            { label: 'Excel 明细', value: 'xlsx' },
            { label: 'PDF · 打印', value: 'pdf' },
          ]"
        />
        <Button variant="outline" :disabled="busy || !!changed" @click="download">
          <Download :size="15" />导出
        </Button>
      </template><Button :disabled="busy" @click="generate()">
        <Plus :size="15" />生成报告
      </Button>
    </div>
    <div v-if="panel" class="forms">
      <GenerateForm v-if="panel === 'generate'" />
      <SlackSettings v-else-if="panel === 'slack'" />
      <SlackReview v-else-if="panel === 'review' && review && current" />
    </div>
    <DetailSplit v-else>
      <div class="columns">
        <aside class="stack">
          <div class="toolbar">
            <h2 class="grow">
              报告历史
            </h2>
            <small class="muted">{{ recent.length }}</small>
          </div>
          <SelectField
            v-model="status"
            aria-label="按状态筛选报告"
            :options="['全部', '已确认', '待审核', '已发送']"
          />
          <Input v-model="query" type="search" aria-label="搜索报告" placeholder="搜索历史报告" />
          <p v-if="!recent.length" class="muted">
            没有符合条件的报告
          </p>
          <button
            v-for="r in recent"
            :key="r.id"
            :aria-current="r.series === current?.series ? 'true' : undefined"
            class="entry"
            :disabled="busy"
            @click="open(r)"
          >
            <strong><FileText :size="15" /><span class="ellipsis" :title="r.title">{{ r.filter.from.slice(5).replace('-', ' 月 ') }} 日 · {{ r.kind }}</span></strong><small>V{{ r.version }} · {{ r.state }} · {{ r.delivery }}</small>
          </button>
        </aside>
        <ReportEditor v-if="current" />
        <section v-else class="empty">
          <FileText :size="28" />
          <h3>生成第一份工作报告</h3>
          <p>选择统计周期，汇总提交和工作记录。报告默认保存在本机。</p>
          <Button v-if="!panel" variant="outline" @click="generate()">
            选择周期
          </Button>
        </section>
      </div>
      <template #detail>
        <ReportDetails v-if="current" />
        <p v-else class="muted">
          生成后可在这里核对报告来源。
        </p>
      </template>
    </DetailSplit>
  </section>
</template>

<style scoped>
.forms {
  padding: var(--page-y) var(--page-x);
  overflow: auto;
}
.columns {
  display: grid;
  grid-template-columns: 202px minmax(0, 1fr);
  min-height: 100%;
  align-items: start;
}
.grow {
  flex: 1;
}
.reports aside {
  padding: 20px 11px;
  position: sticky;
  top: 0;

  border-right: 1px solid var(--line);
  height: calc(100vh - var(--title) - var(--status) - var(--head));
  overflow: auto;
  gap: 7px;
}
.entry {
  display: flex;
  flex-direction: column;
  align-items: start;
  text-align: left;
  padding: 11px 10px;
  flex-shrink: 0;
  height: auto;
  white-space: normal;
  border: 0;
  box-shadow: none;
  gap: 8px;
}
.entry small {
  color: var(--muted);
}
.entry strong {
  display: flex;
  gap: 7px;
  align-items: center;
  width: 100%;
  font-weight: 550;
}
.entry svg {
  flex-shrink: 0;
}
.entry small {
  padding-left: 22px;
}
.entry {
  min-width: 0;
}
.entry[aria-current] {
  background: var(--accent);
  color: var(--blue);
}
.empty {
  text-align: center;
  padding: 75px 16px;
  color: var(--muted);
}
.empty h3 {
  color: var(--ink);
}
.empty > button {
  margin-top: 8px;
}
@media (prefers-reduced-motion: no-preference) {
  .reports :deep(form),
  .reports :deep(.content),
  .entry {
    animation: reveal 0.18s ease-out;
  }
  @keyframes reveal {
    from {
      opacity: 0.4;
      transform: translateY(4px);
    }
  }
}
.reports :deep(pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 55vh;
  overflow: auto;
  padding: 16px;
  background: var(--bg);
  font-size: 13px;
  line-height: 1.7;
}
.reports :deep(textarea) {
  display: block;
  width: 100%;
  font: 14px/1.8 monospace;
  margin-top: 8px;
}
.reports :deep(.notice) {
  padding: 12px;
  border-left: 3px solid #dd9527;
  background: color-mix(in srgb, #dd9527 8%, transparent);
  overflow-wrap: anywhere;
}
@media (max-width: 1030px) {
  .columns {
    grid-template-columns: 1fr;
  }
  .reports aside {
    position: static;
    height: auto;
    min-height: auto;
    max-height: 210px;
  }
}
</style>
