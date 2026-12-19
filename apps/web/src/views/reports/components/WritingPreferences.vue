<script setup lang="ts">
import { PenLine } from 'lucide-vue-next';
import { computed } from 'vue';
import { Button, SelectField, Textarea } from '@/components/ui';
import { useReportTemplates } from '../composables/useReportTemplates';
import ModelResult from './ModelResult.vue';

const { c, sample, state, job, run } = useReportTemplates();
const excerpt = computed(() => state.reports.find(r => r.id === sample.value)?.body.slice(0, 12000));
</script>

<template>
  <div class="preferences">
    <section>
      <label>风格、业务术语与禁用表达<Textarea
        v-model="c.style"
        rows="7"
        placeholder="例如，先写交付结果，再说明影响。保留产品名称，少用技术缩写。"
      /></label>
      <label class="group">报告按什么组织<SelectField
        v-model="c.groupBy"
        aria-label="报告按什么组织"
        :options="['项目', '分组', '业务']"
      /></label>
      <p class="muted">
        组织方式同样用于不使用 AI 的报告。
      </p>
    </section>
    <section>
      <label>从现有报告提炼风格<SelectField
        v-model="sample"
        aria-label="从现有报告提炼风格"
        :options="[
          { label: '选择一份报告', value: '' },
          ...state.reports.map(r => ({ label: `${r.title} · v${r.version}`, value: r.id })),
        ]"
        :disabled="!!job"
      /></label>
      <p class="muted">
        选择报告后可在本机预览。确认提炼时，只把选中报告的正文片段发送给模板与风格服务。
      </p>
      <pre v-if="excerpt">{{ excerpt }}</pre>
      <Button variant="outline" type="button" :disabled="!!job || !sample" @click="run('风格')">
        <PenLine />提炼写作偏好
      </Button>
      <ModelResult :modes="['风格']" />
    </section>
  </div>
</template>

<style scoped>
.preferences {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 28px;
  align-items: start;
}
@container (max-width: 760px) {
  .preferences {
    grid-template-columns: minmax(0, 1fr);
  }
}
section {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.group {
  max-width: 260px;
}
</style>
