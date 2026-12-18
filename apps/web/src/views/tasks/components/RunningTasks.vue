<script setup lang="ts">
import { Activity, CheckCircle2, Pause, Play, X } from 'lucide-vue-next';

import { Button } from '@/components/ui';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { state, busy, task } = usePreferences();
</script>

<template>
  <section class="stack">
    <div class="toolbar">
      <Activity class="symbol" />
      <h2>正在执行</h2>
      <span class="pill">{{ state.tasks.length }}</span>
    </div>
    <div v-if="!state.tasks.length" class="row muted">
      <CheckCircle2 class="symbol" />当前没有进行中的任务
    </div>
    <TransitionGroup name="task">
      <div v-for="item in state.tasks" :key="item.id" class="row">
        <div class="grow">
          <strong>{{ item.name }}</strong><span v-if="!item.paused" class="running" />
          <p class="muted">
            {{ item.paused ? '等待恢复 · ' : '' }}{{ item.message }}
          </p>
        </div>
        <Button
          variant="outline"
          :disabled="busy"
          @click="task(item.id, item.paused ? 'resume' : 'pause')"
        >
          <Play v-if="item.paused" />
          <Pause v-else />{{ item.paused ? '恢复' : '暂停' }}
        </Button>
        <Button variant="outline" class="danger" :disabled="busy" @click="task(item.id, 'cancel')">
          <X />取消
        </Button>
      </div>
    </TransitionGroup><small v-if="state.tasks.length">暂停及取消在任务下次检查进度时生效。同步任务与报告任务分别控制。</small>
    <hr>
    <h2>当前计划</h2>
    <div class="toolbar">
      <span class="grow muted">本地日报</span>{{ state.config.auto ? `每天 ${state.config.time}` : '已关闭' }}
    </div>
    <div class="toolbar">
      <span class="grow muted">定时同步</span>{{ state.config.syncEvery ? `每 ${state.config.syncEvery} 分钟` : '已关闭' }}
    </div>
    <div class="toolbar">
      <span class="grow muted">启用项目</span>{{ state.projects.filter(p => p.enabled).length }} 个
    </div>
    <div class="toolbar">
      <span class="grow muted">时区</span>{{ state.config.zone }}
    </div>
    <hr>
    <h2>最近执行</h2>
    <small v-if="!state.logs.length">暂无执行记录</small>
    <div v-for="(log, i) in state.logs.slice(0, 4)" :key="i">
      <small>{{
        new Date(log.time).toLocaleString('zh-CN', {
          timeZone: state.config.zone,
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      }}
        · {{ log.type }}</small>
      <p class="ellipsis" :title="log.message">
        {{ log.message }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.stack {
  font-size: 13px;
  gap: 15px;
  overflow-wrap: anywhere;
}
hr {
  border-color: var(--line);
  margin: 6px 0;
}
.stack .row {
  font-size: 13px;
}
.row .grow {
  flex-basis: 100%;
}
.running {
  display: inline-block;
  width: 6px;
  height: 6px;
  background: var(--green);
  margin-left: 10px;
  vertical-align: middle;
  border-radius: 50%;
  animation: beacon 2s ease-out infinite;
}
@keyframes beacon {
  from {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--green) 30%, transparent);
  }
  70%,
  to {
    box-shadow: 0 0 0 6px transparent;
  }
}
.task-enter-active {
  animation: rise 0.18s var(--ease-out);
}
.task-leave-active {
  animation: appear 0.12s reverse;
}
.task-move {
  transition: transform 0.18s var(--ease-out);
}
</style>
