<script setup lang="ts">
import { RefreshCw, RotateCw } from 'lucide-vue-next';
import { watch } from 'vue';
import { useRoute } from 'vue-router';
import { useApp } from '@/client';
import { Button } from '@/components/ui';
import DetailSplit from '@/layouts/DetailSplit.vue';
import SettingsTabs from '@/views/settings/components/SettingsTabs.vue';
import { providePreferences } from '@/views/settings/composables/usePreferences';
import ExecutionLogs from './components/ExecutionLogs.vue';
import RunningTasks from './components/RunningTasks.vue';
import ScheduledTasks from './components/ScheduledTasks.vue';

const { refresh } = useApp();
const { tab, busy, sync, perform, state } = providePreferences([
  '定时任务',
  '执行记录',
  '失败任务',
]);
const route = useRoute();
watch(() => route.query.plan, (id) => {
  if (id)
    tab.value = '定时任务';
}, { immediate: true });
</script>

<template>
  <section class="desktop-page settings">
    <SettingsTabs title="任务中心">
      <template #actions>
        <Button variant="ghost" uniform title="刷新" aria-label="刷新" :disabled="busy" @click="perform(() => refresh())">
          <RotateCw :size="15" />
        </Button><Button
          variant="outline"
          :disabled="busy || !state.projects.some(p => p.enabled)"
          @click="sync()"
        >
          <RefreshCw :size="15" />同步全部
        </Button>
      </template>
      <DetailSplit>
        <div :key="tab" class="preferences-body" :inert="busy" :aria-busy="busy">
          <ScheduledTasks v-if="tab === '定时任务'" />
          <ExecutionLogs v-else />
        </div>
        <template #detail>
          <RunningTasks />
        </template>
      </DetailSplit>
    </SettingsTabs>
  </section>
</template>

<style scoped src="../settings/preferences.css"></style>
