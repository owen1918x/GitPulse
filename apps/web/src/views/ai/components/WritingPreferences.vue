<script setup lang="ts">
import { PenLine } from 'lucide-vue-next';
import { Button, SelectField, Textarea } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { c, saveSettings, sample, state, job, run } = useAiWorkspace();
</script>

<template>
  <div class="grid2">
    <section class="panel">
      <h3>写作偏好</h3>
      <label>风格、业务术语与禁用表达<Textarea
        v-model="c.style"
        rows="8"
        placeholder="例如，先写交付结果，再说明影响。保留产品名称，少用技术缩写。"
      /></label>
      <Button @click="saveSettings">
        保存偏好
      </Button>
    </section>
    <section class="panel">
      <h3>从现有报告提炼</h3>
      <label>仅本次提炼引用的报告<SelectField
        v-model="sample"
        aria-label="仅本次提炼引用的报告"
        :options="[
          { label: '不引用', value: '' },
          ...state.reports.map(r => ({ label: `${r.title} · v${r.version}`, value: r.id })),
        ]"
        :disabled="!!job"
      /></label>
      <p class="muted">
        选择报告后可在本机预览。确认提炼时，仅将本次选中的正文片段发送给提示词服务。
      </p>
      <pre v-if="sample">{{ state.reports.find(r => r.id === sample)?.body.slice(0, 12000) }}</pre>
      <Button variant="outline" :disabled="!!job || !sample" @click="run('风格')">
        <PenLine />提炼写作偏好
      </Button>
    </section>
  </div>
</template>
