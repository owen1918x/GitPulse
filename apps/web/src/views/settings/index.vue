<script setup lang="ts">
import { watch } from 'vue';
import { focusUpdates } from '@/layouts/updateCheck';
import SettingsTabs from '@/views/settings/components/SettingsTabs.vue';
import { providePreferences } from '@/views/settings/composables/usePreferences';
import DataMaintenance from './components/DataMaintenance.vue';
import GeneralPreferences from './components/GeneralPreferences.vue';
import PrivacySettings from './components/PrivacySettings.vue';
import StatisticsRules from './components/StatisticsRules.vue';

const { tab, busy } = providePreferences(['基础设置', '统计规则', '数据管理', '隐私与权限']);
watch(
  focusUpdates,
  (focus) => {
    if (focus)
      tab.value = '基础设置';
  },
  { immediate: true },
);
</script>

<template>
  <section class="desktop-page settings system">
    <SettingsTabs title="系统设置">
      <div :key="tab" class="preferences-body" :inert="busy" :aria-busy="busy">
        <GeneralPreferences v-if="tab === '基础设置'" />
        <StatisticsRules v-else-if="tab === '统计规则'" />
        <DataMaintenance v-else-if="tab === '数据管理'" />
        <PrivacySettings v-else />
      </div>
    </SettingsTabs>
  </section>
</template>

<style scoped src="./preferences.css"></style>

<style scoped src="./system.css"></style>
