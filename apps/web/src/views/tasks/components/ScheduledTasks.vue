<script setup lang="ts">
import { ArrowUpRight, CalendarClock, RefreshCw } from 'lucide-vue-next';
import { SelectField, Switch } from '@/components/ui';
import CountField from '@/components/ui/CountField.vue';
import TimePicker from '@/components/ui/time-picker/TimePicker.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';
import ReportPlans from './ReportPlans.vue';

const { state, c } = usePreferences();
function toggleDaily(value: boolean) {
  c.value.auto = value;
  if (!value)
    c.value.autoAI = false;
}
</script>

<template>
  <div class="schedule">
    <section>
      <header>
        <CalendarClock :size="17" /><h2>每日工作报告</h2>
        <RouterLink to="/ai?tab=数据与隐私">模型与授权<ArrowUpRight :size="14" /></RouterLink>
      </header>
      <label class="option">
        每天自动生成本地日报
        <Switch :model-value="c.auto" aria-label="每天自动生成本地日报" @update:model-value="toggleDaily" />
      </label>
      <div class="option">
        <span>生成时间 <small>{{ c.zone }}</small></span>
        <TimePicker v-model="c.time" required label="生成时间" :disabled="!c.auto" />
      </div>
      <div class="option">
        没有有效提交时
        <SelectField
          v-model="c.empty"
          aria-label="没有有效提交时"
          :options="[
            { value: '跳过', label: '跳过' },
            { value: '草稿', label: '生成草稿' },
            { value: '工作记录', label: '有工作记录时生成' },
          ]"
          :disabled="!c.auto"
        />
      </div>
      <label class="option">
        允许定时调用 AI 总结
        <Switch v-model="c.autoAI" :disabled="!c.auto" />
      </label>
      <p v-if="!state.config.meId || state.config.ignored.includes(state.config.meId)">
        保存前请到 <RouterLink to="/people">人员管理</RouterLink> 设置本人，或在下方添加指定人员的报告计划。
      </p>
      <p v-else>
        统计{{ state.config.me }}在所有启用项目中的工作。生成前先同步，错过时补最近一期。发送到 Slack 仍需审核。
      </p>
    </section>
    <section>
      <header>
        <RefreshCw :size="16" /><h2>后台同步</h2>
        <RouterLink to="/settings">启动与备份<ArrowUpRight :size="14" /></RouterLink>
      </header>
      <div class="option">
        <span>同步间隔 <small>分钟，设为 0 关闭</small></span>
        <CountField v-model="c.syncEvery" label="同步间隔" :min="0" />
      </div>
      <div class="option">
        <span>同步并发数 <small>1 至 10 个项目</small></span>
        <CountField v-model="c.syncLimit" label="同步并发数" :min="1" :max="10" />
      </div>
      <p>开启后可能立即同步一次。隐藏到托盘时继续运行，退出 GitPulse 后暂停。</p>
    </section>
    <ReportPlans />
  </div>
</template>

<style scoped>
.schedule {
  max-width: 780px;
  overflow-wrap: anywhere;
  font-size: 13px;
}
section + section {
  border-top: var(--hairline) solid var(--color-border);
  margin-top: 22px;
  padding-top: 22px;
}
header,
.option,
header > a {
  display: flex;
  align-items: center;
}
header {
  gap: 8px;
  margin-bottom: 10px;
}
header > svg {
  color: var(--app-color-icon-secondary);
}
h2 {
  font-size: 15px;
}
header > a {
  margin-left: auto;
  color: var(--sub);
  font-size: 12px;
  gap: 3px;
}
header > a:hover,
p a {
  color: var(--blue);
}
.option {
  justify-content: space-between;
  min-height: 46px;
  gap: 5px 12px;
  flex-wrap: wrap;
  padding: 5px 0;
}
.schedule label.option {
  cursor: var(--cursor-interaction);
  display: flex;
  width: 100%;
}
.option :deep([role='combobox']) {
  width: 175px;
  max-width: 100%;
}
small,
p {
  font-size: 12px;
  color: var(--sub);
}
small {
  margin-left: 6px;
}
p {
  margin: 9px 0 0;
  line-height: 1.75;
}
:root[data-density='compact'] .option {
  min-height: 39px;
  padding-block: 3px;
}
:root[data-density='compact'] section + section {
  margin-top: 15px;
  padding-top: 15px;
}
</style>
