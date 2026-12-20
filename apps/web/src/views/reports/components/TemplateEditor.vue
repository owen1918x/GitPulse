<script setup lang="ts">
import { dropRetired, reportRules, retiredIn } from '@gitpulse/shared';
import { Braces, Copy, PenLine, Play, Plus, Trash2 } from 'lucide-vue-next';
import { computed, nextTick, ref } from 'vue';
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SelectField,
  Textarea,
} from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import WorkspaceDate from '@/components/WorkspaceDate.vue';
import { useReportTemplates } from '../composables/useReportTemplates';
import ModelResult from './ModelResult.vue';
import PromptBlocks from './PromptBlocks.vue';

const {
  c,
  selected,
  template,
  draft,
  history,
  request,
  variables,
  job,
  run,
  choices,
  project,
  date,
  loading,
  trial,
  create,
  remove,
  defaultsUsing,
  previewTrial,
  state,
} = useReportTemplates();
const inserting = ref(false);
let restoreEditor = false;
function closeVariables(event: Event) {
  if (restoreEditor)
    event.preventDefault();
  restoreEditor = false;
}
const labels: Record<string, string> = {
  author: '作者',
  startDate: '开始日期',
  endDate: '结束日期',
  projects: '项目',
};
const sampleValues: Record<string, string> = {
  author: '示例成员',
  startDate: '2026-01-01',
  endDate: '2026-01-01',
  projects: '示例商城',
};
const preview = computed(() =>
  draft.value.replace(/\{\{(\w+)\}\}/g, (_, name: string) => sampleValues[name] ?? ''));
const retired = computed(() => retiredIn(draft.value));
const retiredLabel = computed(() => retired.value.map(v => `{{${v}}}`).join('、'));
const material = computed(() => ({
  基础: '已授权项目的提交说明、项目名称和统计数据，以及关联的工作记录',
  标准: '已授权项目的提交说明、项目名称、统计数据、变更文件路径及变更量，以及关联的工作记录',
  深度: '标准范围的内容，另附允许发送差异的项目的代码差异',
})[state.config.aiMode]);
const usedBy = computed(() => defaultsUsing(selected.value));
const editorBox = ref<HTMLElement>();
async function insert(variable: string) {
  const editor = editorBox.value?.querySelector('textarea');
  if (!editor)
    return;
  const token = `{{${variable}}}`;
  const cursor = editor.selectionStart;
  draft.value = draft.value.slice(0, cursor) + token + draft.value.slice(editor.selectionEnd);
  restoreEditor = true;
  inserting.value = false;
  await nextTick();
  editor.focus();
  editor.setSelectionRange(cursor + token.length, cursor + token.length);
}
</script>

<template>
  <div class="editor">
    <section>
      <div class="toolbar">
        <SelectField
          v-model="selected"
          aria-label="报告模板"
          :options="c.templates.map(t => t.name)"
          :disabled="!!job"
        /><Button variant="outline" type="button" :disabled="!!job" @click="create(true)">
          <Plus />新建
        </Button><Button variant="outline" type="button" :disabled="!!job" @click="create(false)">
          <Copy />另存
        </Button><Button
          variant="ghost" uniform
          type="button"
          aria-label="删除模板"
          title="删除模板"
          :disabled="!!job || c.templates.length < 2"
          @click="remove"
        >
          <Trash2 />
        </Button>
      </div>
      <p class="muted">
        {{ usedBy.length ? `当前是${usedBy.join('、')}的默认模板。` : '当前不是任何周期的默认模板，可在生成报告时手动选用。' }}
      </p>
      <div ref="editorBox" class="draft">
        <div class="toolbar">
          <label class="grow" for="template-draft">写作要求</label>
          <Popover v-model:open="inserting">
            <PopoverTrigger as-child>
              <Button variant="link" type="button">
                <Braces />插入变量
              </Button>
            </PopoverTrigger>
            <PopoverContent
              class="w-auto p-0"
              align="end"
              aria-label="插入变量"
              @close-auto-focus="closeVariables"
            >
              <div class="variables">
                <Button v-for="v in variables" :key="v" variant="ghost" type="button" @click="insert(v)">
                  {{ labels[v] }}<code>{{ v }}</code>
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <Textarea id="template-draft" v-model="draft" rows="9" />
      </div>
      <div v-if="retired.length" class="notice" role="status">
        <p>
          {{ retiredLabel }} 已停用，会被替换为空。{{ state.config.aiMode === '深度' ? '提交、统计和允许发送的代码差异' : '提交和统计' }}会自动附在模板之后，模板里只需写要求。
        </p>
        <Button variant="outline" type="button" @click="draft = dropRetired(draft)">
          移除这些变量
        </Button>
      </div>
      <Disclosure>
        <template #title>
          用模型调整模板
        </template>
        <label>希望怎样调整？<Textarea
          v-model="request"
          placeholder="例如，面向管理者，每个项目最多两条，突出业务价值。"
        />
        </label>
        <div class="toolbar">
          <Button variant="outline" type="button" :disabled="!!job" @click="run('优化')">
            <PenLine />{{ history.length ? '继续修改' : '生成模板' }}
          </Button>
        </div>
        <ModelResult :modes="['优化']" />
        <Disclosure v-if="history.length">
          <template #title>
            本次调整记录
          </template>
          <pre>{{ history.join('\n\n') }}</pre>
        </Disclosure>
      </Disclosure>
      <Disclosure v-if="template?.history.length">
        <template #title>
          历史版本
        </template>
        <div v-for="(v, i) in template.history" :key="i" class="version">
          <pre>{{ v }}</pre>
          <Button variant="outline" type="button" @click="draft = v">
            恢复至编辑区
          </Button>
        </div>
      </Disclosure>
    </section>
    <section aria-labelledby="final-prompt">
      <h3 id="final-prompt">
        实际发送给模型的内容
      </h3>
      <PromptBlocks :template="preview" :style="c.style" :rules="reportRules(c.groupBy)" template-note="变量为示例值">
        <p class="muted">
          {{ material }}。当前输入范围：{{ state.config.aiMode }}。
        </p>
      </PromptBlocks>
      <div class="toolbar">
        <Button variant="outline" type="button" :disabled="!!job || !draft.trim()" @click="run('试用')">
          <Play />用示例数据试运行
        </Button>
      </div>
      <p class="muted">
        试运行会调用模型，可能消耗额度。
      </p>
      <ModelResult :modes="['试用', '真实数据']" />
      <Disclosure>
        <template #title>
          使用已授权的真实数据
        </template>
        <p v-if="!choices.length" class="muted">
          请先在 <RouterLink to="/ai?tab=数据与隐私">AI 管理 · 数据与隐私</RouterLink> 为至少一个项目开启 AI 授权。
        </p>
        <template v-else>
          <label>统计项目<SelectField
            v-model="project"
            aria-label="统计项目"
            :options="choices.map(p => ({ label: p.name, value: p.id }))"
          /></label>
          <div class="field">
            日期<WorkspaceDate v-model="date" label="试运行日期" />
          </div>
          <p class="muted">
            仅使用当前索引，包含所选项目当天全部人员的授权提交和关联工作记录。预览不会调用模型，试运行不创建报告。
          </p>
          <Button
            variant="outline"
            type="button"
            :disabled="loading || !!job || !date || !draft.trim()"
            @click="previewTrial"
          >
            {{ loading ? '正在准备…' : '预览真实输入' }}
          </Button>
          <template v-if="trial">
            <strong>{{ trial.target }}</strong>
            <span v-if="trial.batches > 1" class="muted">本次只试运行 {{ trial.batches }} 批中的第一批。</span>
            <pre>{{ trial.text }}</pre>
            <div class="toolbar">
              <Button type="button" :disabled="!!job" @click="run('真实数据')">
                确认并试运行
              </Button><Button variant="outline" type="button" @click="trial = undefined">
                清除预览
              </Button>
            </div>
          </template>
        </template>
      </Disclosure>
    </section>
  </div>
</template>

<style scoped>
.editor {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 28px;
  align-items: start;
}
@container (max-width: 760px) {
  .editor {
    grid-template-columns: minmax(0, 1fr);
  }
}
.editor > section {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.toolbar > [role='combobox'] {
  flex: 1;
  min-width: 120px;
}
.draft textarea {
  margin-top: 6px;
}
.notice {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  background: var(--side);
  border-left: 3px solid var(--caution);
}
.version {
  display: grid;
  gap: 8px;
  margin-bottom: 12px;
}
.field {
  display: grid;
  gap: 7px;
  font-size: 13px;
}
.variables {
  display: grid;
  width: 214px;
  padding: 5px;
}
.variables button {
  justify-content: space-between;
  width: 100%;
  color: var(--ink);
  padding-inline: 9px;
}
.variables code {
  font-size: 12px;
  color: var(--sub);
}
</style>
