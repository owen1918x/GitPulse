<script setup lang="ts">
import { ShieldCheck } from 'lucide-vue-next';
import { computed } from 'vue';
import { Button, Input, SelectField, Textarea } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { c, saveSettings, state } = useAiWorkspace();
const invalidDiff = computed(() => !Number.isInteger(c.value.maxDiff)
  || c.value.maxDiff < 100 || c.value.maxDiff > 50000);
async function saveRules() {
  if (invalidDiff.value) {
    if (c.value.aiMode === '深度')
      return;
    c.value.maxDiff = state.config.maxDiff;
  }
  await saveSettings();
}
</script>

<template>
  <section class="panel">
    <div class="toolbar">
      <ShieldCheck />
      <h3>受限模式</h3>
      <div class="grow" />
      <RouterLink to="/projects">管理项目授权</RouterLink>
    </div>
    <p class="muted">
      仅使用已授权项目的提交和关联工作记录。独立工作记录不会发送，模型不能直接读取项目目录。
    </p>
    <div class="grid2">
      <label>输入范围<SelectField
        v-model="c.aiMode"
        aria-label="输入范围"
        :options="[
          { value: '基础', label: '基础 · 标题、作者、项目、统计' },
          { value: '标准', label: '标准 · 附带文件路径及变更量' },
          { value: '深度', label: '深度 · 仅对额外授权的项目发送代码差异' },
        ]"
      /></label>
      <label>按什么组织报告<SelectField
        v-model="c.groupBy"
        aria-label="按什么组织报告"
        :options="['项目', '分组', '业务']"
      /></label>
    </div>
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
      系统会过滤常见密钥、环境变量文件及证书，但不能保证识别所有敏感文本。生成前请预览输入。
    </p>
    <Button :disabled="c.aiMode === '深度' && invalidDiff" @click="saveRules">
      保存规则
    </Button>
  </section>
</template>
