<script setup lang="ts">
import { Button, Checkbox, Input } from '@/components/ui';
import { useReports } from '../composables/useReports';

const { cfg, busy, panel, configure } = useReports();
</script>

<template>
  <form class="panel stack" @submit.prevent="configure">
    <h3>Slack 发送设置</h3>
    <label><Checkbox v-model="cfg.enabled" /> 启用 Slack 发送审核</label>
    <p class="muted">
      实际频道由 Incoming Webhook 绑定。请核对频道标签与 Webhook。保存不会发送测试消息。
    </p>
    <label>工作区与频道标签<Input
      v-model="cfg.target"
      placeholder="团队 · #daily"
      :required="cfg.enabled"
    /></label>
    <label>Slack Webhook<Input
      v-model="cfg.url"
      type="password"
      autocomplete="new-password"
      placeholder="留空保留已保存的凭证"
    /></label>
    <div class="toolbar">
      <Button :disabled="busy">
        保存设置
      </Button><Button
        variant="outline"
        type="button"
        @click="
          () => {
            panel = '';
            cfg.url = '';
          }
        "
      >
        取消
      </Button>
    </div>
  </form>
</template>
