<script setup lang="ts">
import { ArrowUpRight, HardDrive, SlidersHorizontal } from 'lucide-vue-next';
import { Button, SelectField } from '@/components/ui';
import CountField from '@/components/ui/CountField.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';

import DesktopPreferences from './DesktopPreferences.vue';

const { state, c, zones, busy, startup } = usePreferences();
</script>

<template>
  <div class="grid2">
    <section class="panel stack">
      <h2><SlidersHorizontal class="symbol" />通用偏好</h2>
      <label class="setting">统计时区<SelectField v-model="c.zone" aria-label="统计时区" :options="zones" /></label>
      <label class="setting">工作报告组织方式<SelectField
        v-model="c.groupBy"
        aria-label="工作报告组织方式"
        :options="['项目', '分组', '业务']"
      /></label>
      <small>按业务归纳需使用 AI 总结。</small>
      <div class="setting small">
        同步并发数<CountField v-model="c.syncLimit" label="同步并发数" :min="1" :max="10" />
      </div>
      <div class="setting small">
        AI 并发数<CountField v-model="c.aiLimit" label="AI 并发数" :min="1" :max="5" />
      </div>
      <RouterLink class="link" to="/tasks">设置定时任务 ↗</RouterLink>
    </section>
    <DesktopPreferences />
    <section class="panel stack">
      <h2><HardDrive class="symbol" />运行环境</h2>
      <div class="setting">
        Git <span class="pill">{{ state.git || '未检测到' }}</span>
      </div>
      <div class="setting">
        AI Agent <span class="muted">{{ state.agents.join('、') || '未检测到' }}</span>
      </div>
      <div class="setting">
        启动方式 <span>{{ state.desktop ? '桌面应用' : '本地服务' }}</span>
      </div>
      <div v-if="state.desktop" class="setting">
        登录时启动
        <Button variant="outline" :disabled="busy" @click="startup">
          {{ state.startup ? '关闭自动启动' : '开启自动启动' }}
        </Button>
      </div>
      <small v-else>桌面版可配置登录时自动启动。</small>
      <div class="setting">
        Slack · {{ state.config.slack ? '已启用' : '未启用'
        }}<RouterLink class="btn" to="/reports?slack=1">配置 Slack <ArrowUpRight /></RouterLink>
      </div>
    </section>
  </div>
</template>
