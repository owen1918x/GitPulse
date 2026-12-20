<script setup lang="ts">
import { Send } from 'lucide-vue-next';
import { Button } from '@/components/ui';
import { useReports } from '../composables/useReports';

import ReportCoverage from './ReportCoverage.vue';

const { review, current, busy, send, tab, panel } = useReports();
function revise() {
  review.value = undefined;
  panel.value = '';
  tab.value = '编辑';
}
</script>

<template>
  <section v-if="review && current" class="review">
    <h2>审核 Slack 消息 <span>V{{ current.version }}</span></h2>
    <dl>
      <dt>目标标签</dt><dd><strong>{{ review.target }}</strong></dd>
      <dt>Webhook 指纹</dt><dd><code>{{ review.fingerprint }}</code></dd>
    </dl>
    <ReportCoverage :current="current" />
    <h3>最终消息</h3>
    <pre tabindex="0" aria-label="最终消息">{{ review.text }}</pre>
    <footer class="toolbar">
      <Button variant="outline" :disabled="busy" @click="revise">
        返回修改
      </Button>
      <Button :disabled="busy" @click="send">
        <Send :size="15" />确认发送
      </Button>
    </footer>
  </section>
</template>

<style scoped>
.review {
  max-width: 720px;
  margin: 12px auto;
  overflow-wrap: anywhere;
}
.review h2 {
  font-size: 18px;
}
h2 span,
dt {
  color: var(--sub);
  font-size: 13px;
  font-weight: 400;
}
.review dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 10px 18px;
  margin: 18px 0;
  padding-block: 16px;
  align-items: baseline;
  border-block: var(--hairline) solid var(--color-border);
}
dd {
  margin: 0;
}
.review pre {
  background: var(--side);
  margin: 10px 0 18px;
  padding: 16px;
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 14px;
  line-height: 1.8;
  font-family: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 44vh;
  overflow: auto;
}
.review footer {
  justify-content: flex-end;
}
</style>
