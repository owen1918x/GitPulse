<script setup lang="ts">
import type { Report } from '@gitpulse/shared';
import { TriangleAlert } from 'lucide-vue-next';

defineProps<{ current: Report }>();
</script>

<template>
  <div v-if="current.status !== '完整' || current.warnings.length" class="coverage">
    <TriangleAlert :size="15" />
    <div>
      <strong>统计数据{{ current.status }}</strong>
      <p v-for="(message, i) in current.warnings" :key="i">
        {{ message }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.coverage {
  display: flex;
  gap: 8px;
  align-items: baseline;
  font-size: 13px;
  margin-bottom: 20px;
  line-height: 1.7;
}
.coverage svg {
  color: light-dark(#905314, #f9c572);
  flex: none;
  align-self: start;
  margin-top: 3px;
}
.coverage p {
  color: var(--sub);
}
</style>
