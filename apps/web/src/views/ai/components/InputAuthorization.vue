<script setup lang="ts">
import type { Project } from '@gitpulse/shared';
import { ShieldCheck } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox, Input, SelectField, Switch, Textarea } from '@/components/ui';
import { confirmDiffSharing } from '@/services/aiConsent';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { post, refresh, notify } = useApp();
const { c, saveSettings, state } = useAiWorkspace();
const invalidDiff = computed(() => !Number.isInteger(c.value.maxDiff)
  || c.value.maxDiff < 100 || c.value.maxDiff > 50000);
const projects = computed(() => state.projects.filter(p => p.enabled && !p.link));
const authorized = computed(() => projects.value.filter(p => p.ai).length);
const pending = ref('');
async function saveRules() {
  if (invalidDiff.value) {
    if (c.value.aiMode === '深度')
      return;
    c.value.maxDiff = state.config.maxDiff;
  }
  await saveSettings();
}
async function authorize(p: Project, change: Pick<Project, 'ai' | 'deep'>) {
  if (pending.value)
    return;
  if (
    change.deep
    && !p.deep
    && !(await confirmDiffSharing(p.name))
  ) {
    return;
  }
  pending.value = p.id;
  try {
    await post('/projects', [{ ...p, ai: change.ai, deep: change.ai && change.deep }]);
    await refresh();
    notify(change.ai ? `已更新「${p.name}」的 AI 授权` : `已停止向 AI 发送「${p.name}」的数据`);
  }
  finally {
    pending.value = '';
  }
}
</script>

<template>
  <section class="panel">
    <div class="toolbar">
      <ShieldCheck />
      <h3>输入范围</h3>
    </div>
    <p class="muted">
      默认使用受限模式：模型只收到下方已授权项目整理后的提交和关联工作记录，不能直接读取项目目录。独立工作记录不会发送。
    </p>
    <label class="scope">输入范围<SelectField
      v-model="c.aiMode"
      aria-label="输入范围"
      :options="[
        { value: '基础', label: '基础 · 提交说明、项目名称、统计数据' },
        { value: '标准', label: '标准 · 另附变更文件路径及变更量' },
        { value: '深度', label: '深度 · 另附代码差异，仅限下方允许的项目' },
      ]"
    /></label>
  </section>
  <section class="panel" aria-labelledby="project-authorization">
    <div class="toolbar">
      <h3 id="project-authorization" class="grow">
        项目授权
      </h3>
      <small class="muted">{{ authorized }} / {{ projects.length }} 个项目允许 AI 分析 · 开关立即生效</small>
    </div>
    <p v-if="!projects.length" class="muted">
      还没有统计项目。请先在 <RouterLink to="/projects">项目管理</RouterLink> 添加项目。
    </p>
    <p v-if="projects.length && c.aiMode !== '深度'" class="muted">
      代码差异只在输入范围为“深度”时发送，当前为“{{ c.aiMode }}”，所以“发送代码差异”暂不可选。
    </p>
    <ul v-if="projects.length" class="projects">
      <li v-for="p in projects" :key="p.id" :aria-busy="pending === p.id">
        <span class="grow ellipsis">{{ p.name }}<small v-if="p.group" class="muted">{{ p.group }}</small></span>
        <label class="inline" :class="{ off: !p.ai || c.aiMode !== '深度' }">
          <Checkbox
            :model-value="p.deep"
            :disabled="!p.ai || c.aiMode !== '深度' || !!pending"
            @update:model-value="authorize(p, { ai: true, deep: $event === true })"
          /><span>发送代码差异</span>
        </label>
        <Switch
          :model-value="p.ai"
          :aria-label="`允许 AI 分析「${p.name}」`"
          :disabled="!!pending"
          @update:model-value="authorize(p, { ai: $event, deep: p.deep })"
        />
      </li>
    </ul>
    <p class="muted">
      项目描述和业务背景会随项目数据一起提供。本机 Agent 也可能使用远程模型。
    </p>
  </section>
  <section class="panel">
    <h3>文件与差异</h3>
    <label v-if="c.aiMode === '深度'">每次提交最多发送的差异字符数<Input
      v-model.number="c.maxDiff"
      type="number"
      :aria-invalid="invalidDiff"
      :aria-describedby="invalidDiff ? 'diff-limit-error' : undefined"
      min="100"
      max="50000"
    /></label>
    <small v-if="c.aiMode === '深度' && invalidDiff" id="diff-limit-error" role="alert" style="color: var(--red)">请输入 100 至 50000 之间的整数，例如 6000。</small>
    <label>额外排除文件，每行一个匹配规则<Textarea
      v-model="c.aiIgnore"
      rows="4"
      placeholder="**/private/**"
    />
    </label>
    <p class="muted">
      系统会过滤常见密钥、环境变量文件及证书，但不能保证识别所有敏感文本。生成报告前可以预览 AI 输入。
    </p>
    <div class="toolbar end">
      <span class="grow muted">输入范围和文件规则需要保存</span>
      <Button :disabled="c.aiMode === '深度' && invalidDiff" @click="saveRules">
        保存输入范围与规则
      </Button>
    </div>
  </section>
</template>

<style scoped>
.scope {
  max-width: 420px;
}
.toolbar.end {
  justify-content: flex-end;
}
.toolbar.end > .muted {
  font-size: 12px;
}
.projects {
  margin: 0;
  padding: 0;
  list-style: none;
}
.projects li {
  display: flex;
  align-items: center;
  gap: 18px;
  min-height: 44px;
  padding: 4px 8px;
  border-top: var(--hairline) solid var(--color-border-subtle);
  font-size: 13px;
}
.projects li:first-child {
  border-top: 0;
}
.projects li > .grow {
  flex: 1;
  min-width: 0;
}
.projects small {
  margin-left: 8px;
}
.projects label.inline {
  display: flex;
  flex: none;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
  color: var(--sub);
}
.projects label.off {
  opacity: 0.5;
}
</style>
