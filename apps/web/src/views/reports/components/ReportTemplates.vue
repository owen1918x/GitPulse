<script setup lang="ts">
import { defaultKinds } from '@gitpulse/shared';
import { onBeforeRouteLeave } from 'vue-router';
import { Button, SelectField } from '@/components/ui';
import { isSettingsLink } from '@/layouts/desktop';
import { confirm as confirmAction } from '@/services/dialog';
import { useReports } from '../composables/useReports';
import { provideReportTemplates } from '../composables/useReportTemplates';
import TemplateEditor from './TemplateEditor.vue';
import WritingPreferences from './WritingPreferences.vue';

const { closeTemplates } = useReports();
const { c, dirty, saving, save, job } = provideReportTemplates();
function discard() {
  return !(dirty.value || job.value)
    || confirmAction('未保存的模板修改会丢失，正在进行的试运行也会停止。', '放弃模板修改？', '放弃修改', true);
}
onBeforeRouteLeave(to => isSettingsLink(to) || discard());
async function close() {
  if (await discard())
    closeTemplates();
}
</script>

<template>
  <form class="templates" :aria-busy="saving" @submit.prevent="save">
    <header class="toolbar">
      <h2 class="grow">
        报告模板
      </h2>
      <Button variant="outline" type="button" @click="close">
        关闭
      </Button>
    </header>
    <p class="muted">
      模板只写“怎么写”。用 AI 生成报告时，提交、统计和统一写作规则会自动附在模板之后。
    </p>
    <section aria-labelledby="template-defaults">
      <h3 id="template-defaults">
        默认模板
      </h3>
      <div class="defaults">
        <label>其他周期<SelectField
          v-model="c.template"
          aria-label="其他周期默认模板"
          :options="c.templates.map(t => t.name)"
        /></label>
        <label v-for="kind in defaultKinds" :key="kind">{{ kind }}<SelectField
          :model-value="c.kindTemplates[kind] ?? ''"
          :aria-label="`${kind}默认模板`"
          :options="[{ label: '跟随其他周期', value: '' }, ...c.templates.map(t => t.name)]"
          @update:model-value="c.kindTemplates[kind] = String($event) || undefined"
        /></label>
      </div>
    </section>
    <section aria-labelledby="template-editing">
      <h3 id="template-editing">
        编辑模板
      </h3>
      <TemplateEditor />
    </section>
    <section aria-labelledby="writing-preferences">
      <h3 id="writing-preferences">
        写作偏好
      </h3>
      <WritingPreferences />
    </section>
    <footer class="toolbar">
      <span>{{ dirty ? '有未保存的修改' : '所有修改已保存' }}</span>
      <Button type="submit" :disabled="saving || !dirty || !!job">
        {{ saving ? '正在保存…' : '保存' }}
      </Button>
    </footer>
  </form>
</template>

<style scoped>
.templates {
  container-type: inline-size;
  margin: clamp(0px, 4vh - 20px, 36px) auto 0;
  max-width: 1040px;
  overflow-wrap: anywhere;
}
h2 {
  margin: 0;
  font-size: 18px;
}
.templates > header {
  position: sticky;
  top: calc(-1 * var(--page-y));
  z-index: 2;
  margin-top: calc(-1 * var(--page-y));
  padding: var(--page-y) 0 12px;
  border-bottom: var(--hairline) solid var(--color-border);
  background: var(--paper);
}
h3 {
  margin: 0 0 14px;
  font-size: 14px;
  font-weight: 600;
}
section {
  border-bottom: var(--hairline) solid var(--color-border);
  padding: 22px 0;
}
section:last-of-type {
  border-bottom: 0;
}
.defaults {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
@container (max-width: 640px) {
  .defaults {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.templates :deep(label) {
  display: grid;
  gap: 7px;
  min-width: 0;
  font-size: 13px;
}
.templates :deep(label > [role='combobox']),
.templates :deep(.toolbar > [role='combobox']) {
  color: var(--ink);
}
.templates :deep(label > [role='combobox']) {
  width: 100%;
}
.templates :deep(.muted),
footer span {
  margin: 0;
  color: var(--sub);
  font-size: 12px;
  line-height: 1.75;
  text-wrap: pretty;
}
.templates > .muted {
  margin-top: 8px;
}
section > .muted {
  margin-top: 10px;
}
.templates :deep(.toolbar) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.templates :deep(button:not([role='combobox'])) {
  justify-self: start;
}
.templates :deep(textarea) {
  font: inherit;
  font-size: 14px;
  line-height: 1.75;
  resize: vertical;
}
.templates :deep(pre) {
  margin: 0;
  max-height: 260px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  background: var(--side);
  text-wrap: pretty;
}
.templates :deep(svg) {
  width: 15px;
  height: 15px;
}
footer {
  position: sticky;
  bottom: calc(-1 * var(--page-y));
  z-index: 2;
  justify-content: flex-end;
  padding: 16px 0 calc(16px + var(--page-y));
  margin-bottom: calc(-1 * var(--page-y));
  border-top: var(--hairline) solid var(--color-border);
  background: var(--paper);
}
footer span {
  margin-right: auto;
}
</style>
