<script setup lang="ts">
import { RefreshCw } from 'lucide-vue-next';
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
</script>

<template>
  <section class="desktop-page settings">
    <SettingsTabs title="任务中心">
      <template #actions>
        <Button variant="outline" :disabled="busy" @click="perform(() => refresh())">
          <RefreshCw :class="{ spin: busy }" />刷新
        </Button><Button
          variant="outline"
          :disabled="busy || !state.projects.some(p => p.enabled)"
          @click="sync()"
        >
          同步全部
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
