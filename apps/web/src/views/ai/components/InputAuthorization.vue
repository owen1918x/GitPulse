<script setup lang="ts">
import { ShieldCheck } from 'lucide-vue-next';
import { Button, Input, SelectField, Textarea } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { c, saveSettings } = useAiWorkspace();
</script>

<template>
  <section class="panel">
    <div class="toolbar">
      <ShieldCheck />
      <h3>受限模式</h3>
    </div>
    <p class="muted">
      仅使用在项目管理中已开启 AI
      的项目及关联工作记录。独立工作记录不发送。项目分析模式需要可验证的目录隔离，当前不开放直接读取业务仓库。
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
    <label>每次提交最多发送的差异字符数<Input
      v-model.number="c.maxDiff"
      type="number"
      min="100"
      max="50000"
    /></label>
    <label>额外排除文件，每行一个匹配规则<Textarea v-model="c.aiIgnore" placeholder="**/private/**" />
    </label>
    <p class="muted">
      系统会过滤常见密钥、环境变量文件及证书，但不能保证识别所有敏感文本。生成前请预览输入。
    </p>
    <Button @click="saveSettings">
      保存规则
    </Button>
  </section>
</template>
