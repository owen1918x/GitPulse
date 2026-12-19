<script setup lang="ts">
import { ArrowUpRight } from 'lucide-vue-next';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { state } = usePreferences();
</script>

<template>
  <section class="panel stack">
    <h2>本机数据与外部服务</h2>
    <div class="row">
      <div class="grow">
        <strong>本地工作区</strong>
        <p class="muted">
          数据保存在本机。保留提交元数据、文件统计、报告和授权摘要，完整代码差异按需读取。
        </p>
      </div>
      <RouterLink class="setting-link" to="/ai?tab=数据与隐私">项目授权 <ArrowUpRight :size="14" /></RouterLink>
    </div>
    <div class="row">
      <div class="grow">
        <strong>AI 服务与授权</strong>
        <p class="muted">
          当前输入范围为{{ state.config.aiMode }}。本地 Agent
          也可能请求远程模型，请核对服务及可用数据范围。
        </p>
      </div>
      <RouterLink class="setting-link" to="/ai?tab=数据与隐私">管理 AI <ArrowUpRight :size="14" /></RouterLink>
    </div>
    <div class="row">
      <div class="grow">
        <strong>Slack</strong>
        <p class="muted">
          当前{{ state.config.slack ? '已启用' : '已关闭' }}。报告仅在逐次审核确认后发送。
        </p>
      </div>
      <RouterLink class="setting-link" to="/reports?slack=1">配置 Slack <ArrowUpRight :size="14" /></RouterLink>
    </div>
  </section>
</template>
