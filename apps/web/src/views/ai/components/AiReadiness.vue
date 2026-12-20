<script setup lang="ts">
import { CircleAlert, CircleCheck } from 'lucide-vue-next';
import { useAiReadiness } from '@/services/aiReadiness';

const readiness = useAiReadiness();
</script>

<template>
  <section v-if="!readiness.ready" class="readiness" aria-labelledby="ai-readiness">
    <h2 id="ai-readiness">
      还差 {{ readiness.items.filter(item => !item.ok).length }} 步就能用 AI 生成报告
    </h2>
    <ul>
      <li v-for="item in readiness.items" :key="item.label" :class="{ ok: item.ok }">
        <CircleCheck v-if="item.ok" aria-hidden="true" /><CircleAlert v-else aria-hidden="true" />
        <span class="grow"><strong>{{ item.label }}</strong><small>{{ item.detail }}</small></span>
        <RouterLink v-if="!item.ok" :to="item.to">{{ item.action }}</RouterLink>
        <span v-else class="sr-only">已完成</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.readiness {
  margin-top: var(--page-y);
  padding: 14px 16px;
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--side);
}
h2 {
  margin: 0 0 8px;
  font-size: 14px;
}
ul {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  font-size: 13px;
}
li > svg {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--caution);
}
li.ok > svg {
  color: var(--green);
}
.grow {
  flex: 1;
  min-width: 0;
}
small {
  margin-left: 8px;
  color: var(--sub);
  font-size: 12px;
}
a {
  color: var(--blue);
  font-size: 13px;
}
</style>
