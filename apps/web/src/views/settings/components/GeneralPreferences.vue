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
      <div class="setting">
        <span>报告按什么组织<small>按{{ state.config.groupBy }}组织。按业务归纳需使用 AI 总结。</small></span>
        <RouterLink class="setting-link" to="/reports?templates=1">在报告模板中修改 <ArrowUpRight :size="14" /></RouterLink>
      </div>

      <div class="setting">
        同步并发数<CountField v-model="c.syncLimit" label="同步并发数" :min="1" :max="10" />
      </div>
      <div class="setting">
        <span>AI 并发请求上限<small>当前 {{ state.config.aiLimit }} 个。</small></span>
        <RouterLink class="setting-link" to="/ai?tab=模型服务">在 AI 管理中修改 <ArrowUpRight :size="14" /></RouterLink>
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
