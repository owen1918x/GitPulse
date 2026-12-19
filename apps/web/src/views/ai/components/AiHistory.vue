<script setup lang="ts">
import { Search } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { Button, Input } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { state } = useAiWorkspace();
const query = ref('');
const failuresOnly = ref(false);
const week = computed(() => {
  const since = Date.now() - 7 * 864e5;
  const recent = state.aiCalls.filter(call => call.time >= since);
  return {
    count: recent.length,
    failed: recent.filter(call => !call.ok).length,
    tokens: recent.reduce((sum, call) => sum + (call.tokens ?? 0), 0),
    unmetered: recent.filter(call => call.ok && call.tokens === undefined).length,
    metered: recent.some(call => call.tokens !== undefined),
  };
});
const calls = computed(() => {
  const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: state.config.zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const date = new Intl.DateTimeFormat('zh-CN', { timeZone: state.config.zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const search = query.value.trim().toLowerCase();
  return state.aiCalls
    .filter(call => !failuresOnly.value || !call.ok)
    .filter(call => !search || [call.purpose, call.service, call.model, call.error ?? ''].some(field => field.toLowerCase().includes(search)))
    .map(call => ({ ...call, day: date.format(call.time), clock: clock.format(call.time) }));
});
const reportIds = computed(() => new Set(state.reports.map(r => r.id)));
const legacy = computed(() => !state.aiCalls.length && state.logs.some(log => log.type === 'AI'));
function duration(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} 秒`;
}
</script>

<template>
  <section class="panel history">
    <div class="toolbar">
      <h3 class="grow">
        AI 调用记录
      </h3>
      <div class="filters" role="group" aria-label="筛选调用记录">
        <Button variant="ghost" :aria-pressed="!failuresOnly" @click="failuresOnly = false">
          全部
        </Button>
        <Button variant="ghost" :aria-pressed="failuresOnly" @click="failuresOnly = true">
          失败
        </Button>
      </div>
      <label class="search">
        <Search />
        <Input
          v-model="query"
          type="search"
          placeholder="搜索用途、服务或原因"
          aria-label="搜索调用记录"
          @keydown.esc.stop="query = ''"
        />
      </label>
    </div>
    <p class="muted" aria-live="polite">
      近 7 天调用 {{ week.count }} 次<template v-if="week.failed">
        ，<span class="issue">失败 {{ week.failed }} 次</span>
      </template><template v-if="week.tokens">
        ，用量 {{ week.tokens.toLocaleString('zh-CN') }} tokens
      </template><template v-if="week.unmetered">
        （{{ week.metered ? `${week.unmetered} 次调用` : '服务' }}未返回用量）
      </template>。只记录用途、耗时和结果，不保存提示词与返回内容。
    </p>
    <p v-if="!state.aiCalls.length" class="muted">
      {{ legacy ? '升级前的调用记录在任务中心的执行记录中查看。' : '暂无调用。浏览工作台和同步项目不会调用 AI。' }}
    </p>
    <p v-else-if="!calls.length" class="muted">
      {{ failuresOnly && !query ? '近期没有失败的调用。' : '没有匹配的调用记录。' }}
    </p>
    <table v-else aria-label="AI 调用记录">
      <thead>
        <tr>
          <th scope="col">
            时间
          </th>
          <th scope="col">
            用途
          </th>
          <th scope="col">
            服务 · 模型
          </th>
          <th scope="col" class="num">
            耗时
          </th>
          <th scope="col" class="num">
            用量
          </th>
          <th scope="col">
            结果
          </th>
        </tr>
      </thead>
      <tbody>
        <template v-for="(call, i) in calls" :key="call.id">
          <tr v-if="call.day !== calls[i - 1]?.day">
            <th colspan="6" class="date">
              {{ call.day }}
            </th>
          </tr>
          <tr>
            <td class="time">
              {{ call.clock }}
            </td>
            <td>{{ call.purpose }}</td>
            <td class="service">
              {{ call.service }}<small>{{ call.model }}</small>
            </td>
            <td class="num">
              {{ duration(call.ms) }}
            </td>
            <td class="num">
              {{ call.tokens?.toLocaleString('zh-CN') ?? '—' }}
            </td>
            <td>
              <span :class="{ issue: !call.ok }">{{ call.ok ? '完成' : call.error || '失败' }}</span>
              <RouterLink
                v-if="call.report && reportIds.has(call.report)"
                class="report"
                :to="{ path: '/reports', query: { report: call.report } }"
              >
                打开报告
              </RouterLink>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.history {
  container-type: inline-size;
}
.filters {
  display: flex;
  gap: 2px;
}
.filters :deep(button[aria-pressed='true']) {
  background: var(--soft);
  color: var(--ink);
}
.search {
  position: relative;
  display: flex;
  align-items: center;
}
.search svg {
  position: absolute;
  left: 9px;
  width: 14px;
  height: 14px;
  color: var(--sub);
  pointer-events: none;
}
.search input {
  width: min(220px, 100%);
  padding-left: 30px;
}
table {
  table-layout: fixed;
  width: 100%;
  font-size: 13px;
}
th,
td {
  padding: 8px 6px;
  vertical-align: top;
  text-align: left;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
  overflow-wrap: anywhere;
}
thead th {
  font-weight: 500;
  color: var(--sub);
}
thead th:nth-child(1) {
  width: 84px;
}
thead th:nth-child(2) {
  width: 112px;
}
thead th:nth-child(4),
thead th:nth-child(5) {
  width: 76px;
}
.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.date {
  padding: 6px;
  color: var(--sub);
  background: var(--side);
  font-weight: 500;
}
.time {
  color: var(--sub);
  font-variant-numeric: tabular-nums;
}
.service small {
  display: block;
  color: var(--sub);
  font-size: 12px;
}
.issue {
  color: var(--red);
}
.report {
  display: block;
  margin-top: 2px;
  color: var(--blue);
  font-size: 12px;
}
@container (max-width: 560px) {
  thead th:nth-child(5),
  tbody td:nth-child(5) {
    display: none;
  }
}
</style>
