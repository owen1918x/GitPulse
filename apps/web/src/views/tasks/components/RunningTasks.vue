<script setup lang="ts">
import { needsAttention } from '@gitpulse/shared';
import { Pause, Play, X } from 'lucide-vue-next';
import { computed, nextTick, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Button } from '@/components/ui';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { state, busy, task, dirty } = usePreferences();
const route = useRoute();
const router = useRouter();
watch(() => route.query.task, async (id) => {
  if (typeof id !== 'string')
    return;
  await nextTick();
  if (route.query.task !== id)
    return;
  const query = { ...route.query };
  delete query.task;
  await router.replace({ query });
  const item = document.getElementById(`job-${id}`);
  item?.focus({ preventScroll: true });
  item?.scrollIntoView({ block: 'center' });
}, { immediate: true });
const timestamp = computed(() => new Intl.DateTimeFormat('zh-CN', {
  timeZone: state.config.zone,
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
}));
</script>

<template>
  <aside class="monitor">
    <section>
      <h2>正在执行 <small v-if="state.tasks.length">{{ state.tasks.length }}</small></h2>
      <p v-if="!state.tasks.length" class="idle">
        当前没有进行中的任务
      </p>
      <div v-for="item in state.tasks" :id="`job-${item.id}`" :key="item.id" tabindex="-1" class="job">
        <strong :class="{ paused: item.paused }">{{ item.name }}</strong>
        <p>{{ item.paused ? '等待恢复 · ' : '' }}{{ item.message }}</p>
        <div class="toolbar">
          <Button
            variant="outline"
            :disabled="busy"
            @click="task(item.id, item.paused ? 'resume' : 'pause')"
          >
            <Play v-if="item.paused" :size="13" />
            <Pause v-else :size="13" />{{ item.paused ? '恢复' : '暂停' }}
          </Button>
          <Button variant="outline" :disabled="busy" @click="task(item.id, 'cancel')">
            <X :size="14" />取消
          </Button>
        </div>
      </div>
      <small v-if="state.tasks.length">暂停或取消将在下次检查进度时生效。同步与报告任务分别控制。</small>
    </section>
    <section>
      <h2>{{ dirty ? '已保存的计划' : '当前计划' }}</h2>
      <dl>
        <dt>本地日报</dt><dd>{{ state.config.auto ? `每天 ${state.config.time}` : '已关闭' }}</dd>
        <dt>定时同步</dt><dd>{{ state.config.syncEvery ? `每 ${state.config.syncEvery} 分钟` : '已关闭' }}</dd>
        <dt>启用项目</dt><dd>{{ state.projects.filter(p => p.enabled).length }} 个</dd>
        <dt>时区</dt><dd>{{ state.config.zone }}</dd>
      </dl>
    </section>
    <section>
      <h2>最近执行</h2>
      <small v-if="!state.logs.length">暂无执行记录</small>
      <div v-for="(log, i) in state.logs.slice(0, 4)" :key="i" class="latest">
        <small :class="{ issue: needsAttention(log) }">{{ log.type }}</small>
        <time>{{ timestamp.format(log.time) }}</time>
        <p :class="{ ellipsis: !needsAttention(log) }" :title="log.message">
          {{ log.message }}
        </p>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.monitor {
  font-size: 13px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
section + section {
  border-top: var(--hairline) solid var(--color-border);
  padding-top: 18px;
  margin-top: 18px;
}
h2 {
  margin-bottom: 13px;
}
small,
dt,
time,
.idle,
.job p {
  font-weight: 400;
  color: var(--sub);
}
small,
time {
  font-size: 12px;
}
p,
dd,
dl {
  margin: 0;
}
dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 10px 14px;
}
dd {
  text-align: right;
}
.job {
  margin-bottom: 12px;
}
.job strong::before,
.idle::before {
  content: '';
  display: inline-block;
  vertical-align: 2px;
  width: 6px;
  height: 6px;
  margin-right: 8px;
  border-radius: 50%;
  background: var(--green);
}
.job strong.paused::before,
.idle::before {
  background: var(--weak);
}
.job p {
  margin: 4px 0 8px;
}
.latest {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 3px 8px;
  margin-bottom: 12px;
}
.latest p {
  grid-column: 1 / -1;
}
.latest p:not(.ellipsis) {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.issue {
  color: var(--red);
}
:root[data-density='compact'] section + section {
  margin-top: 14px;
  padding-top: 14px;
}
</style>
