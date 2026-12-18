<script setup lang="ts">
import { computed, ref } from 'vue';
import { Input } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { state } = useAiWorkspace();
const query = ref('');
const entries = computed(() =>
  state.logs.filter(
    l => l.type === 'AI' && l.message.toLowerCase().includes(query.value.trim().toLowerCase()),
  ),
);
</script>

<template>
  <section class="panel">
    <div class="toolbar">
      <h3 class="grow">
        AI 调用记录
      </h3>
      <small class="muted" aria-live="polite">{{ entries.length }} 条</small>
      <Input v-model="query" type="search" placeholder="搜索调用记录" aria-label="搜索调用记录" />
    </div>
    <p v-if="!state.logs.some(l => l.type === 'AI')" class="muted">
      暂无调用。查看工作台和同步项目不会触发 AI。
    </p>
    <p v-else-if="!entries.length" class="muted">
      没有匹配的调用记录。
    </p>
    <ul v-else>
      <li v-for="(log, i) in entries" :key="i">
        <time class="muted">{{ new Date(log.time).toLocaleString() }}</time>
        <span>{{ log.message }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
input[type='search'] {
  width: min(220px, 100%);
}
li {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 9px 8px;
  border-top: 1px solid var(--line);
  font-size: 13px;
}
li:hover {
  background: var(--side);
}
time {
  width: 170px;
}
li span {
  flex: 1 1 280px;
  overflow-wrap: anywhere;
}
</style>
