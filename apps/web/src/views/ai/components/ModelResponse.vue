<script setup lang="ts">
import { Square } from 'lucide-vue-next';
import { Button } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { job, result, stop } = useAiWorkspace();
</script>

<template>
  <section v-if="job || result" class="panel">
    <div class="toolbar">
      <h3 role="status">
        {{ job ? '正在测试连接…' : '服务返回' }}
      </h3>
      <Button v-if="job" variant="outline" @click="stop">
        <Square />取消
      </Button>
    </div>
    <pre v-if="result">{{ result }}</pre>
  </section>
</template>
