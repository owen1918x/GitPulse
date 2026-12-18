<script setup lang="ts">
import { CalendarClock, Clock3 } from 'lucide-vue-next';
import { SelectField, Switch } from '@/components/ui';
import CountField from '@/components/ui/CountField.vue';
import TimePicker from '@/components/ui/time-picker/TimePicker.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { state, c } = usePreferences();
</script>

<template>
  <div class="grid2">
    <section class="panel stack">
      <h2><CalendarClock class="symbol" />每日工作报告</h2>
      <label><Switch
        v-model="c.auto"
        @update:model-value="
          value => {
            if (!value) c.autoAI = false;
          }
        "
      />每天自动生成本地日报</label>
      <div class="setting">
        生成时间 · {{ c.zone
        }}<TimePicker v-model="c.time" required label="生成时间" :disabled="!c.auto" />
      </div>
      <label class="setting">没有有效提交时<SelectField
        v-model="c.empty"
        aria-label="没有有效提交时"
        :options="[
          { value: '跳过', label: '跳过' },
          { value: '草稿', label: '生成草稿' },
          { value: '工作记录', label: '有工作记录时生成' },
        ]"
        :disabled="!c.auto"
      /></label>
      <label><Switch v-model="c.autoAI" :disabled="!c.auto" />允许定时调用 AI 总结</label>
      <p class="muted">
        统计范围为{{
          state.config.me || '全部人员'
        }}、全部已启用项目。先同步再生成，漏执行时补最近一期。不会自动发送到 Slack。
      </p>
      <RouterLink class="link" to="/ai">管理模型与输入授权 ↗</RouterLink>
    </section>
    <section class="panel stack">
      <h2><Clock3 class="symbol" />后台同步</h2>
      <div class="setting small">
        间隔（分钟）<CountField v-model="c.syncEvery" label="同步间隔" :min="0" />
      </div>
      <small>设置为 0 停止定时同步。启用后首次可能立即执行，随后按间隔更新。</small>
      <div class="setting small">
        同步并发数<CountField v-model="c.syncLimit" label="同步并发数" :min="1" :max="10" />
      </div>
      <p class="muted">
        任务需要 GitPulse 保持运行。隐藏到托盘后任务继续执行，退出应用后暂停。
      </p>
      <RouterLink class="link" to="/settings">配置登录启动与备份 ↗</RouterLink>
    </section>
  </div>
</template>
