<script setup lang="ts">
import { Button, Checkbox, Input } from '@/components/ui';
import { useReports } from '../composables/useReports';

const { cfg, busy, panel, configure } = useReports();
function cancel() {
  cfg.value.url = '';
  panel.value = '';
}
</script>

<template>
  <form class="settings" @submit.prevent="configure">
    <header>
      <h2>Slack 发送设置</h2>
      <p>报告默认保存在本机。启用后，每次发送仍须手动审核。</p>
    </header>
    <label class="enable"><Checkbox v-model="cfg.enabled" :disabled="busy" /> 启用 Slack 发送审核</label>
    <label>工作区与频道标签
      <Input v-model="cfg.target" placeholder="团队 · #daily" :disabled="busy" :required="cfg.enabled" />
    </label>
    <label>Slack Webhook
      <Input
        v-model="cfg.url"
        type="password"
        :disabled="busy"
        autocomplete="new-password"
        placeholder="留空保留已保存的凭证"
        aria-describedby="channel-hint"
      />
    </label>
    <p id="channel-hint">
      实际频道由 Incoming Webhook 决定，请核对它与上方标签是否一致。
    </p>
    <footer class="toolbar">
      <span class="grow">保存不会发送测试消息</span>
      <Button variant="outline" type="button" :disabled="busy" @click="cancel">
        取消
      </Button>
      <Button type="submit" :disabled="busy">
        保存设置
      </Button>
    </footer>
  </form>
</template>

<style scoped>
.settings {
  max-width: 540px;
  margin: clamp(4px, 5vh, 56px) auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 22px;
}
.settings h2 {
  font-size: 18px;
  margin-bottom: 6px;
}
.settings p,
footer span {
  color: var(--sub);
  font-size: 13px;
  margin: 0;
  line-height: 1.7;
}
.settings label {
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
}
.settings .enable {
  display: flex;
  align-items: center;
  border-block: var(--hairline) solid var(--color-border);
  padding: 16px 0;
}
#channel-hint {
  margin-top: -15px;
}
.settings footer {
  padding-top: 16px;
  border-top: var(--hairline) solid var(--color-border);
}
footer span {
  min-width: 130px;
}
</style>
