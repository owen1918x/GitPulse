<script setup lang="ts">
import { includeWorkNotes, personalDay, templateFor } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { Button, Checkbox, SelectField } from '@/components/ui';
import WorkspaceDate from '@/components/WorkspaceDate.vue';
import ScopeFields from '@/views/dashboard/components/ScopeFields.vue';
import { useReports } from '../composables/useReports';
import PromptBlocks from './PromptBlocks.vue';

const {
  kind,
  mode,
  range,
  align,
  state,
  busy,
  sample,
  aiSample,
  aiSections,
  canInherit,
  inherit,
  panel,
  create,
  template,
  pickTemplate,
  openTemplates,
} = useReports();

const includeNotes = computed({
  get: () => {
    return includeWorkNotes(range.value, state.config, !state.projects.some(p => p.enabled));
  },
  set: (v: boolean) => { range.value.includeNotes = v; },
});
const canOrganize = computed(() => kind.value === '日报' && personalDay(range.value, state.config, !state.projects.some(p => p.enabled)));
watch([canOrganize, mode], () => {
  if (!canOrganize.value && mode.value === '事项')
    mode.value = '提交';
}, { immediate: true });
const generating = ref(false);
async function submit() {
  if (busy.value || generating.value)
    return;
  generating.value = true;
  try {
    await create();
  }
  finally {
    generating.value = false;
  }
}
</script>

<template>
  <form :aria-busy="busy" @submit.prevent="submit">
    <h2>生成工作报告</h2>
    <div class="dates">
      <div class="field">
        周期
        <SelectField
          v-model="kind"
          aria-label="周期"
          :options="['日报', '周报', '月报', '自定义']"
          :disabled="busy"
          @update:model-value="align"
        />
      </div>
      <div class="field">
        开始日期
        <WorkspaceDate v-model="range.from" label="开始日期" :disabled="busy" required @change="align" />
      </div>
      <div class="field">
        结束日期
        <WorkspaceDate
          v-model="range.to"
          label="结束日期"
          :min="range.from"
          :disabled="busy || kind !== '自定义'"
          required
        />
      </div>
    </div>
    <section>
      <h3>统计范围</h3>
      <ScopeFields :filter="range" />
      <label v-if="mode !== '数据'" class="toolbar"><Checkbox v-model="includeNotes" />包含我的工作记录</label>
    </section>
    <section>
      <h3>生成方式</h3>
      <div class="toolbar method">
        <SelectField
          v-model="mode"
          aria-label="生成方式"
          :options="[
            { label: '整理提交说明', value: '提交' },
            ...(canOrganize ? [{ label: '按工作事项', value: '事项' }] : []),
            { label: '纯数据统计', value: '数据' },
            { label: 'AI 总结', value: 'AI' },
          ]"
          :disabled="busy"
        />
        <template v-if="mode === 'AI'">
          <Button variant="outline" type="button" :disabled="busy" @click="sample">
            {{ busy && !generating ? '正在读取…' : '预览 AI 输入' }}
          </Button>
          <RouterLink to="/ai">AI 设置</RouterLink>
        </template>
        <span v-else-if="mode === '事项'">仅整理当日个人进展，不带入历史背景或接续计划</span>
        <span v-else-if="mode === '数据'">仅列出统计数据，省略提交说明和工作记录</span>
        <span v-else-if="kind === '周报' || kind === '月报'">优先采用已确认的日报，其余日期用提交和工作记录补充</span>
        <span v-else>按{{ state.config.groupBy === '分组' ? '分组' : '项目' }}整理提交说明，附上同期工作记录</span>
      </div>
      <template v-if="mode === 'AI'">
        <div class="field template">
          报告模板
          <SelectField
            :model-value="template"
            aria-label="报告模板"
            :options="state.config.templates.map(t => ({
              label: t.name === templateFor(state.config, kind) ? `${t.name}（${kind}默认）` : t.name,
              value: t.name,
            }))"
            :disabled="busy"
            @update:model-value="pickTemplate(String($event))"
          />
        </div>
        <p>
          按“{{ state.config.aiMode }}”输入范围调用 AI 服务。
          <button type="button" class="link" :disabled="busy" @click="openTemplates">
            管理报告模板
          </button>
        </p>
        <template v-if="aiSample">
          <p>以下为当前索引的预览，同步后内容可能更新。</p>
          <PromptBlocks
            v-if="aiSections"
            class="preview"
            :template="aiSections.template"
            :style="aiSections.style"
            :rules="aiSections.rules"
          >
            <p v-if="aiSections.material.length > 1">
              共 {{ aiSections.material.length }} 批，每批单独发送。
            </p>
            <pre v-for="(batch, i) in aiSections.material" :key="i" tabindex="0">{{ batch }}</pre>
          </PromptBlocks>
          <details class="raw">
            <summary>{{ aiSections ? '查看完整原文' : '查看预览' }}</summary>
            <pre tabindex="0">{{ aiSample }}</pre>
          </details>
        </template>
      </template>
      <label v-if="canInherit">
        <Checkbox :model-value="!!inherit" :disabled="busy" @update:model-value="inherit = $event === true ? canInherit : ''" />
        继承手动补充内容，正文重新生成
      </label>
    </section>
    <footer class="toolbar">
      <span>报告保存在本机，不会自动发送</span>
      <Button variant="outline" type="button" :disabled="busy" @click="panel = ''">
        取消
      </Button>
      <Button type="submit" :disabled="busy">
        {{ generating ? '同步并生成中…' : '同步并生成' }}
      </Button>
    </footer>
  </form>
</template>

<style scoped>
form {
  container-type: inline-size;
  margin: clamp(0px, 4vh - 20px, 36px) auto 0;
  max-width: 680px;
  overflow-wrap: anywhere;
}
h2 {
  margin: 0;
  font-size: 18px;
}
h3 {
  margin: 0 0 10px;
  font-size: 13px;
  font-weight: 550;
}
.dates,
section {
  border-bottom: var(--hairline) solid var(--color-border);
  padding: 22px 0;
}
.dates {
  display: grid;
  grid-template-columns: 0.8fr 1fr 1fr;
  gap: 14px;
  align-items: start;
}
.field {
  display: grid;
  gap: 7px;
}
.field,
.method span,
footer span,
li span,
p {
  color: var(--sub);
  font-size: 12px;
}
.field :deep([role='combobox']),
.method :deep([role='combobox']) {
  color: var(--ink);
  width: 100%;
}
.method :deep([role='combobox']) {
  width: max(158px, 27%);
}
.scope {
  column-gap: 24px;
}
.scope-item,
label,
summary {
  display: flex;
  align-items: center;
  gap: 7px;
}
.scope-item svg {
  flex: none;
  color: var(--sub);
}
summary,
a,
.link {
  color: var(--blue);
  font-size: 12px;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}
.template {
  margin-top: 14px;
  max-width: 320px;
}
.preview {
  margin-top: 12px;
}
.preview pre + pre {
  margin-top: 8px;
}
.preview pre {
  max-height: 260px;
}
summary {
  width: fit-content;
  cursor: var(--cursor-interaction);
  margin-top: 12px;
}
details[open] svg {
  transform: rotate(180deg);
}
ul {
  padding: 0;
  margin: 10px 0 0;
  list-style: none;
  max-height: 168px;
  overflow: auto;
}
li {
  padding-block: 5px;
}
li span {
  padding-left: 4px;
}
p {
  margin: 10px 0 0;
  line-height: 1.75;
}
label {
  margin-top: 14px;
}
footer {
  position: sticky;
  bottom: calc(-1 * var(--page-y));
  padding: 18px 0 calc(18px + var(--page-y));
  margin-bottom: calc(-1 * var(--page-y));
  justify-content: flex-end;
  background: var(--paper);
}
footer span {
  margin-right: auto;
}
@container (max-width: 480px) {
  .dates {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .field:first-child,
  footer span {
    grid-column: 1 / -1;
    width: 100%;
  }
}
@container (max-width: 310px) {
  .dates {
    grid-template-columns: 1fr;
  }
}
</style>
