<script setup lang="ts">
import { LoaderCircle, RotateCcw, Unplug } from 'lucide-vue-next';
import { Button } from '@/components/ui';

defineProps<{ error: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <div class="connection" :role="error ? 'alert' : 'status'">
    <template v-if="error">
      <Unplug :size="21" />
      <div>
        <h2>无法加载本地工作区</h2>
        <p>{{ error }}</p>
        <Button variant="outline" @click="$emit('retry')">
          <RotateCcw />重试
        </Button>
      </div>
    </template>
    <template v-else>
      <LoaderCircle class="spin" :size="17" />正在连接本地服务
    </template>
  </div>
</template>

<style scoped>
.connection {
  height: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 12px;
  padding: clamp(18px, 16vh, 160px) 18px 18px;
  overflow: auto;
  font-size: 13px;
  color: var(--sub);
}
.connection svg {
  align-self: flex-start;
}
.connection div {
  max-width: 460px;
  min-width: 0;
  overflow-wrap: anywhere;
}
h2 {
  color: var(--ink);
}
p {
  margin: 6px 0 16px;
  line-height: 1.65;
  white-space: pre-wrap;
}
</style>
