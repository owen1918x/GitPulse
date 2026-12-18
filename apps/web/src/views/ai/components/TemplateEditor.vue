<script setup lang="ts">
import { Copy, Play, Plus, Sparkles } from 'lucide-vue-next';
import { Button, SelectField, Textarea } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import WorkspaceDate from '@/components/WorkspaceDate.vue';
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
</script>

<template>
  <div class="grid2">
    <section class="panel">
      <div class="toolbar">
        <SelectField
          v-model="selected"
          aria-label="提示词模板"
          :options="c.templates.map(t => t.name)"
          :disabled="!!job"
        /><Button variant="outline" @click="copyTemplate(true)">
          <Plus />新建
        </Button><Button variant="outline" @click="copyTemplate()">
          <Copy />另存
        </Button>
      </div>
      <label>编辑提示词<Textarea v-model="draft" rows="8" /></label>
      <div class="toolbar">
        <Button v-for="v in variables" :key="v" variant="outline" @click="draft += `{{${v}}}`">
          {{ v }}
        </Button>
      </div>
      <label>希望怎样调整？<Textarea
        v-model="request"
        placeholder="例如，面向管理者，每个项目最多两条，突出业务价值。"
      />
      </label>
      <div class="toolbar">
        <Button variant="outline" :disabled="!!job" @click="run('优化')">
          <Sparkles />{{ history.length ? '继续修改' : '生成提示词' }}
        </Button><Button @click="storeTemplate">
          保存并设为默认
        </Button>
      </div>
    </section>
    <section class="panel">
      <h3>即时预览</h3>
      <pre>{{ preview }}</pre>
      <Button variant="outline" :disabled="!!job" @click="run('试用')">
        <Play />使用示例试运行
      </Button>
      <p class="muted">
        即时预览不调用模型。生成和试运行会消耗额度。
      </p>
      <h3>使用已授权的真实数据</h3>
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
