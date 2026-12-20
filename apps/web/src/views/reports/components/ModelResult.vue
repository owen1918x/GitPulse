<script setup lang="ts">
import { Square } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { Button } from '@/components/ui';
import { useReportTemplates } from '../composables/useReportTemplates';

const props = defineProps<{ modes: string[] }>();
const { c, draft, job, mode, result, stop } = useReportTemplates();
const shown = computed(() => props.modes.includes(mode.value) && !!(job.value || result.value));
const previous = ref<string>();
const current = computed(() => mode.value === '优化' ? draft.value : c.value.style);
watch(result, () => {
  previous.value = undefined;
});
watch(current, (value) => {
  if (previous.value !== undefined && value !== result.value)
    previous.value = undefined;
});
function adopt() {
  if (mode.value === '优化') {
    previous.value = draft.value;
    draft.value = result.value;
  }
  else {
    previous.value = c.value.style;
    c.value.style = result.value;
  }
}
function undo() {
  if (previous.value === undefined)
    return;
  if (mode.value === '优化')
    draft.value = previous.value;
  else c.value.style = previous.value;
  previous.value = undefined;
}
</script>

<template>
  <div v-if="shown" class="result">
    <div class="toolbar">
      <strong role="status" class="grow">{{ job ? '正在生成…' : '模型返回' }}</strong>
      <Button v-if="job" variant="outline" type="button" @click="stop">
        <Square />取消
      </Button>
      <template v-else-if="mode === '优化' || mode === '风格'">
        <Button v-if="previous === undefined" variant="outline" type="button" @click="adopt">
          {{ mode === '优化' ? '替换写作要求' : '替换写作偏好' }}
        </Button>
        <Button v-else-if="current === result" variant="ghost" type="button" @click="undo">
          撤销替换
        </Button>
      </template>
    </div>
    <pre v-if="result">{{ result }}</pre>
  </div>
</template>

<style scoped>
.result {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-sm);
}
strong {
  font-size: 13px;
}
.grow {
  flex: 1;
}
</style>
