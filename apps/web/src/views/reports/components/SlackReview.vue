<script setup lang="ts">
import { Send } from 'lucide-vue-next';
import { Button } from '@/components/ui';
import { useReports } from '../composables/useReports';

const { review, current, busy, send, tab, panel } = useReports();
</script>

<template>
  <section v-if="review && current" class="panel stack">
    <h3>审核 Slack 消息 · V{{ current.version }}</h3>
    <strong>目标标签 {{ review.target }} · Webhook 指纹 {{ review.fingerprint }}</strong>
    <p v-if="current.status !== '完整' || current.warnings.length" class="notice">
      {{ current.status }} · {{ current.warnings.join('；') }}
    </p>
    <pre>{{ review.text }}</pre>
    <div class="toolbar">
      <Button :disabled="busy" @click="send">
        <Send :size="15" />确认发送
      </Button>
      <Button
        variant="outline"
        :disabled="busy"
        @click="
          () => {
            review = undefined;
            panel = '';
            tab = '编辑';
          }
        "
      >
        返回修改
      </Button>
    </div>
  </section>
</template>
