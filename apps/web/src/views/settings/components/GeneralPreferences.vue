<script setup lang="ts">
import { ArrowUpRight } from 'lucide-vue-next';
import { Button, SelectField } from '@/components/ui';
import CountField from '@/components/ui/CountField.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';

import DesktopPreferences from './DesktopPreferences.vue';

const { state, c, zones, busy, startup } = usePreferences();
const development = import.meta.env.DEV;
</script>

<template>
  <div class="general">
    <DesktopPreferences />
    <section class="panel stack">
      <div class="section-title">
        <h2>统计与报告</h2>
        <RouterLink class="setting-link" to="/tasks">设置定时任务 <ArrowUpRight :size="14" /></RouterLink>
      </div>
      <label class="setting">统计时区<SelectField v-model="c.zone" aria-label="统计时区" :options="zones" /></label>
      <label class="setting"><span>工作报告组织方式<small>按业务归纳需使用 AI 总结。</small></span><SelectField
        v-model="c.groupBy"
        aria-label="工作报告组织方式"
        :options="['项目', '分组', '业务']"
      /></label>

      <div class="setting">
        同步并发数<CountField v-model="c.syncLimit" label="同步并发数" :min="1" :max="10" />
      </div>
      <div class="setting">
        AI 并发数<CountField v-model="c.aiLimit" label="AI 并发数" :min="1" :max="5" />
      </div>
    </section>
    <section class="panel stack">
      <h2>运行环境</h2>
      <div class="setting">
        Git <span class="muted">{{ state.git || '未检测到' }}</span>
      </div>
      <div class="setting">
        AI Agent <span class="muted">{{ state.agents.join('、') || '未检测到' }}</span>
      </div>
      <div class="setting">
        启动方式 <span>{{ state.desktop ? '桌面应用' : '本地服务' }}</span>
      </div>
      <div v-if="state.desktop" class="setting">
        登录时启动
        <span v-if="development" class="muted">开发模式不可用</span>
        <Button v-else variant="outline" :disabled="busy" @click="startup">
          {{ state.startup ? '关闭自动启动' : '开启自动启动' }}
        </Button>
      </div>
      <small v-else>桌面版可配置登录时自动启动。</small>
      <div class="setting">
        Slack · {{ state.config.slack ? '已启用' : '未启用'
        }}<RouterLink class="setting-link" to="/reports?slack=1">配置 Slack <ArrowUpRight :size="14" /></RouterLink>
      </div>
    </section>
  </div>
</template>
