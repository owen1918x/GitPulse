<script setup lang="ts">
import { Square } from 'lucide-vue-next';
import { Button } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { c, job, result, mode, stop, draft } = useAiWorkspace();
</script>

<template>
  <section v-if="job || result" class="panel">
    <div class="toolbar">
      <h3 role="status">
        {{ job ? '正在生成…' : '服务返回' }}
      </h3>
      <Button v-if="job" variant="outline" @click="stop">
        <Square />取消
      </Button><Button v-else-if="mode === '优化'" variant="outline" @click="draft = result">
        采用提示词
      </Button><Button v-else-if="mode === '风格'" variant="outline" @click="c.style = result">
        采用风格
      </Button>
    </div>
    <pre v-if="result">{{ result }}</pre>
  </section>
</template>
