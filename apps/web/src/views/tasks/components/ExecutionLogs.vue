<script setup lang="ts">
import { needsAttention } from '@gitpulse/shared';
import { RefreshCw, Search } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { Button, Input } from '@/components/ui';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { tab, state, sync, busy } = usePreferences();
const search = ref('');
const failuresOnly = computed(() => tab.value === '失败任务');
const query = computed(() => search.value.trim().toLowerCase());
const logs = computed(() => {
  const clock = new Intl.DateTimeFormat('zh-CN', {
    timeZone: state.config.zone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const date = new Intl.DateTimeFormat('zh-CN', {
    timeZone: state.config.zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return state.logs
    .filter(log => !failuresOnly.value || needsAttention(log))
    .map(log => ({ ...log, day: date.format(log.time), clock: clock.format(log.time) }))
    .filter(log => [log.type, log.message, log.day, log.clock].some(item => item.toLowerCase().includes(query.value)));
});
const failed = computed(() => state.projects.filter(p => p.enabled && p.error));
</script>

<template>
  <section class="logs">
    <div v-if="failuresOnly && failed.length" class="retry">
      <details>
        <summary>{{ failed.length }} 个项目同步异常</summary>
        <p v-for="p in failed" :key="p.id">
          <strong :title="p.path">{{ p.name }}</strong> · {{ p.error }}
        </p>
      </details>
      <Button
        variant="outline"
        :disabled="busy"
        @click="sync(false, failed.map(p => p.id))"
      >
        <RefreshCw :size="14" />重试失败项目
      </Button>
    </div>
    <header>
      <h2>{{ failuresOnly ? '异常记录' : '执行记录' }}</h2>
      <small aria-live="polite">{{ logs.length }} 条</small>
      <label>
        <Search :size="14" />
        <Input v-model="search" type="search" aria-label="搜索执行记录" placeholder="搜索最近 250 条日志" @keydown.esc.stop="search = ''" />
      </label>
    </header>
    <div v-if="!logs.length" class="empty">
      {{ query ? '没有匹配的记录' : failuresOnly ? '近期没有异常记录' : '暂无执行记录' }}
      <Button v-if="query" variant="link" @click="search = ''">
        清除搜索
      </Button>
    </div>
    <table v-else :aria-label="tab">
      <thead>
        <tr>
          <th scope="col">
            执行时间
          </th>
          <th scope="col">
            类型
          </th>
          <th scope="col">
            详情
          </th>
        </tr>
      </thead>
      <tbody>
        <template v-for="(log, i) in logs" :key="i">
          <tr v-if="log.day !== logs[i - 1]?.day">
            <th colspan="3" class="date">
              {{ log.day }}
            </th>
          </tr>
          <tr>
            <td class="time">
              {{ log.clock }}
            </td>
            <td :class="{ issue: needsAttention(log) }">
              {{ log.type }}
            </td>
            <td>{{ log.message }}</td>
          </tr>
        </template>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.logs {
  font-size: 13px;
  overflow-wrap: anywhere;
  container-type: inline-size;
}
.retry,
header {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.retry {
  justify-content: space-between;
  padding-bottom: 14px;
  border-bottom: var(--hairline) solid var(--color-border);
  align-items: baseline;
}
details {
  flex: 1 1 160px;
  min-width: 0;
}
summary {
  cursor: var(--cursor-interaction);
  color: var(--red);
  font-weight: 550;
}
details p {
  margin-top: 8px;
  color: var(--sub);
}
header label {
  display: flex;
  align-items: center;
  position: relative;
  margin-left: auto;
  max-width: 100%;
}
header svg {
  position: absolute;
  left: 9px;
  color: var(--sub);
  pointer-events: none;
}
header input {
  padding-left: 30px;
  font-size: 13px;
  width: 212px;
  max-width: 100%;
}
table {
  table-layout: fixed;
}
th,
td {
  padding: 8px 6px;
  vertical-align: top;
  border-bottom-color: var(--color-border-subtle);
  white-space: normal;
}
th {
  background: transparent;
}
th:first-child:not(.date) {
  width: 92px;
}
th:nth-child(2) {
  width: 96px;
}
.date {
  padding: 6px;
  color: var(--sub);
  background: var(--side);
}
.time,
small {
  color: var(--sub);
}
.time,
.date {
  font-variant-numeric: tabular-nums;
}
.issue {
  color: var(--red);
}
@container (max-width: 470px) {
  th:first-child:not(.date),
  th:nth-child(2) {
    width: 76px;
  }
  header label {
    width: 100%;
  }
  header input {
    width: 100%;
  }
}
</style>
