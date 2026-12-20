<script setup lang="ts">
import { useElementSize } from '@vueuse/core';
import { FileText, History, LayoutTemplate, Plus, Settings2 } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import EmptyState from '@/components/ui/EmptyState.vue';
import DetailSplit from '@/layouts/DetailSplit.vue';
import GenerateForm from './components/GenerateForm.vue';

import ReportDetails from './components/ReportDetails.vue';
import ReportEditor from './components/ReportEditor.vue';
import ReportExport from './components/ReportExport.vue';
import ReportHistory from './components/ReportHistory.vue';
import ReportTemplates from './components/ReportTemplates.vue';
import SlackReview from './components/SlackReview.vue';
import SlackSettings from './components/SlackSettings.vue';
import { provideReports } from './composables/useReports';

const { slack, busy, generate, panel, review, current, openTemplates } = provideReports();
const workspace = ref<HTMLElement>();
const { width } = useElementSize(workspace);
const compact = computed(() => width.value < 720);
const browsing = ref(false);
const page = ref<HTMLElement>();
let opener = '';
watch(panel, async (active, previous) => {
  if (active) {
    opener = document.activeElement?.getAttribute('data-report-action') || '';
    browsing.value = false;
  }
  await nextTick();
  const target = active
    ? '.forms h2'
    : previous === 'review' && page.value?.querySelector('#report-body')
      ? '#report-body'
      : opener
        ? `[data-report-action="${opener}"]`
        : 'h1';
  const el = page.value?.querySelector<HTMLElement>(target) ?? page.value?.querySelector('h1');
  if (el?.matches('h1,h2'))
    el.tabIndex = -1;
  el?.focus();
});
</script>

<template>
  <section ref="page" class="reports desktop-page">
    <div class="page-head">
      <h1>工作报告</h1>
      <Popover v-if="current && !panel && compact" v-model:open="browsing">
        <PopoverTrigger as-child>
          <Button variant="ghost" uniform title="报告历史" aria-label="报告历史">
            <History :size="16" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" class="w-auto p-0" aria-label="报告历史">
          <div class="history-pop">
            <ReportHistory @selected="browsing = false" />
          </div>
        </PopoverContent>
      </Popover>
      <div class="grow" />
      <template v-if="!panel">
        <Button
          variant="ghost"
          data-report-action="templates"
          title="报告模板"
          aria-label="报告模板"
          :disabled="busy"
          @click="openTemplates"
        >
          <LayoutTemplate :size="15" /> 模板
        </Button>
        <Button
          variant="ghost"
          data-report-action="slack"
          title="Slack 设置"
          aria-label="Slack 设置"
          :disabled="busy"
          @click="slack"
        >
          <Settings2 :size="15" /> Slack
        </Button>
        <ReportExport v-if="current" />
        <Button data-report-action="generate" :disabled="busy" @click="generate()">
          <Plus :size="15" />生成报告
        </Button>
      </template>
    </div>
    <div v-if="panel" :key="panel" class="forms">
      <GenerateForm v-if="panel === 'generate'" />
      <SlackSettings v-else-if="panel === 'slack'" />
      <ReportTemplates v-else-if="panel === 'templates'" />
      <SlackReview v-else-if="panel === 'review' && review && current" />
    </div>
    <DetailSplit v-else-if="current">
      <div ref="workspace" class="columns" :class="{ compact }">
        <ReportHistory v-if="!compact" />
        <ReportEditor />
      </div>
      <template #detail>
        <ReportDetails />
      </template>
    </DetailSplit>
    <EmptyState
      v-else
      :icon="FileText"
      title="生成第一份工作报告"
      description="选择统计周期，汇总提交和工作记录。报告默认保存在本机。"
    >
      <Button data-report-action="first" variant="outline" @click="generate()">
        选择周期
      </Button>
    </EmptyState>
  </section>
</template>

<style scoped>
.forms {
  padding: var(--page-y) var(--page-x);
  overflow: auto;
}
.columns {
  display: grid;
  grid-template-columns: 212px minmax(0, 1fr);
  min-height: 100%;
  align-items: start;
}
.columns.compact {
  grid-template-columns: minmax(0, 1fr);
}
.columns > .history {
  position: sticky;
  top: 0;
  border-right: var(--hairline) solid var(--color-border);
  height: calc(100vh - var(--title) - var(--status) - var(--head));
}
.page-head button:is([data-report-action='slack'], [data-report-action='templates']) {
  width: auto;
}
.history-pop {
  width: 258px;
  height: min(500px, var(--reka-popover-content-available-height));
  padding: 0;
}
.grow {
  flex: 1;
}
@media (prefers-reduced-motion: no-preference) {
  .reports :deep(form),
  .reports :deep(.content) {
    animation: reveal 0.18s ease-out;
  }
  @keyframes reveal {
    from {
      opacity: 0.4;
      transform: translateY(4px);
    }
  }
}
.forms :deep(pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 55vh;
  overflow: auto;
  padding: 16px;
  background: var(--bg);
  font-size: 13px;
  line-height: 1.7;
}
.forms :deep(textarea) {
  display: block;
  width: 100%;
  font: 14px/1.8 monospace;
  margin-top: 8px;
}
</style>
