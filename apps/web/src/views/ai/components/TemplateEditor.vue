<script setup lang="ts">
import { Braces, Copy, PenLine, Play, Plus } from 'lucide-vue-next';
import { nextTick, ref } from 'vue';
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
import { confirm as confirmAction } from '@/services/dialog';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const {
  selected,
  c,
  draft,
  history,
  request,
  variables,
  job,
  run,
  preview,
  choices,
  project,
  date,
  loading,
  trial,
  template,
  copyTemplate,
  storeTemplate,
  previewTrial,
} = useAiWorkspace();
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
  statistics: '统计',
  commits: '提交',
  diff: '代码差异',
};
async function insert(variable: string) {
  const editor = document.querySelector<HTMLTextAreaElement>('#prompt-draft');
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
async function allowChange() {
  return (
    draft.value === template.value.text
    || (await confirmAction(
      '当前模板的修改尚未保存。可以先另存为新模板。',
      '放弃提示词修改？',
      '放弃修改',
      true,
    ))
  );
}
async function switchTemplate(name: string | number) {
  if (selected.value !== name && (await allowChange()))
    selected.value = String(name);
}
async function newTemplate() {
  if (await allowChange())
    await copyTemplate(true);
}
</script>

<template>
  <div class="grid2 editor">
    <section class="panel">
      <div class="toolbar">
        <SelectField
          :model-value="selected"
          aria-label="提示词模板"
          :options="c.templates.map(t => t.name)"
          :disabled="!!job"
          @update:model-value="switchTemplate"
        /><Button variant="outline" :disabled="!!job" @click="newTemplate">
          <Plus />新建
        </Button><Button variant="outline" :disabled="!!job" @click="copyTemplate()">
          <Copy />另存
        </Button>
      </div>
      <div class="draft">
        <div class="toolbar">
          <label class="grow" for="prompt-draft">编辑提示词</label>
          <Popover v-model:open="inserting">
            <PopoverTrigger as-child>
              <Button variant="link">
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
                <Button v-for="v in variables" :key="v" variant="ghost" @click="insert(v)">
                  {{ labels[v] }}<code>{{ v }}</code>
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <Textarea id="prompt-draft" v-model="draft" rows="9" />
      </div>
      <div class="toolbar">
        <Button :disabled="!!job || !draft.trim()" @click="storeTemplate">
          保存并设为默认
        </Button>
      </div>
      <Disclosure>
        <template #title>
          用模型调整提示词
        </template>
        <label>希望怎样调整？<Textarea
          v-model="request"
          placeholder="例如，面向管理者，每个项目最多两条，突出业务价值。"
        />
        </label>
        <div class="toolbar">
          <Button variant="outline" :disabled="!!job" @click="run('优化')">
            <PenLine />{{ history.length ? '继续修改' : '生成提示词' }}
          </Button>
        </div>
      </Disclosure>
    </section>
    <section class="panel">
      <h3>即时预览</h3>
      <pre>{{ preview }}</pre>
      <Button variant="outline" :disabled="!!job" @click="run('试用')">
        <Play />使用示例试运行
      </Button>
      <p class="muted">
        预览使用示例数据。生成和试运行会调用模型，可能消耗额度。
      </p>
      <Disclosure>
        <template #title>
          使用已授权的真实数据
        </template>
        <p v-if="!choices.length" class="muted">
          请在 <RouterLink to="/projects">项目管理</RouterLink> 为至少一个主项目开启 AI。
        </p>
        <template v-else>
          <label>统计项目<SelectField
            v-model="project"
            aria-label="统计项目"
            :options="choices.map(p => ({ label: p.name, value: p.id }))"
          /></label>
          <div class="grid gap-2 text-sm">
            日期<WorkspaceDate v-model="date" label="试运行日期" />
          </div>
          <p class="muted">
            仅使用当前索引，包含所选项目当天全部人员的授权提交和关联工作记录。预览不会调用模型。试运行使用已保存的提示词服务，不创建报告。
          </p>
          <Button
            variant="outline"
            :disabled="loading || !!job || !date || !draft.trim()"
            @click="previewTrial"
          >
            {{ loading ? '正在准备…' : '预览真实输入' }}
          </Button>
          <template v-if="trial">
            <strong>{{ trial.target }}</strong>
            <span v-if="trial.batches > 1">本次只试运行 {{ trial.batches }} 批中的第一批。</span>
            <pre>{{ trial.text }}</pre>
            <div class="toolbar">
              <Button :disabled="!!job" @click="run('真实数据')">
                确认并试运行
              </Button><Button variant="outline" @click="trial = undefined">
                清除预览
              </Button>
            </div>
          </template>
        </template>
      </Disclosure>
      <Disclosure v-if="history.length">
        <template #title>
          修改对话
        </template>
        <pre>{{ history.join('\n\n') }}</pre>
      </Disclosure>
      <Disclosure v-if="template.history.length">
        <template #title>
          模板历史
        </template>
        <div v-for="(v, i) in template.history" :key="i">
          <pre>{{ v }}</pre>
          <Button variant="outline" @click="draft = v">
            恢复至编辑区
          </Button>
        </div>
      </Disclosure>
    </section>
  </div>
</template>

<style scoped>
.editor > .panel {
  border: 0;
}
.editor .toolbar > [role='combobox'] {
  flex: 1;
  min-width: 100px;
}
.draft textarea {
  margin-top: 6px;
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
