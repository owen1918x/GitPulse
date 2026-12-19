<script setup lang="ts">
import { Trash2 } from 'lucide-vue-next';
import { ref } from 'vue';
import { useApp } from '@/client';
import { Button, Switch } from '@/components/ui';

import CountField from '@/components/ui/CountField.vue';
import { confirm as confirmAction } from '@/services/dialog';
import { usePreferences } from '@/views/settings/composables/usePreferences';
import ConfigurationTransfer from './ConfigurationTransfer.vue';

const { state, c, sync, busy, perform } = usePreferences();

const { post, refresh, notify } = useApp();
const showAll = ref(false);
const restore = ref<{ name: string, info: { kind: string, n: number }[] }>();
const kinds: Record<string, string> = {
  report: '报告版本',
  note: '工作记录',
  project: '项目',
  config: '设置',
  clock: '任务时间',
  sent: '发送记录',
};
const backupTime = (name: string) => new Date(Number(name.match(/\d+/)?.[0])).toLocaleString();
function maintenance(action: string, name = '') {
  perform(async () => {
    if (action === 'preview') {
      restore.value = { name, info: await post('/maintenance', { action, name }) };
      return;
    }
    const tips: Record<string, string> = {
      restore: '恢复将替换当前数据库，定时同步、报告计划和 Slack 推送将关闭。AI 服务配置保留，需重新选择模型。确认已核对备份内容？',
      logs: '将永久清空所有历史任务日志和 AI 调用记录。',
      index: '清空后需要重新索引，已删除仓库的提交明细可能无法找回。请先备份。',
    };
    const labels: Record<string, string> = {
      restore: '恢复备份',
      logs: '清空日志',
      index: '清空索引',
    };
    if (
      tips[action]
      && !(await confirmAction(tips[action], `${labels[action]}？`, labels[action], true))
    ) {
      return;
    }
    await post('/maintenance', { action, name });
    if (action === 'restore') {
      window.location.reload();
      return;
    }
    restore.value = undefined;
    await refresh();
    notify(action === 'backup' ? '本地数据库已备份' : '清理完成');
  });
}
</script>

<template>
  <section class="panel stack">
    <div class="toolbar">
      <h2>本地数据库</h2>
      <small>{{ state.backups.length }} 份备份</small>
      <div class="grow" />
      <Button variant="outline" :disabled="busy" @click="maintenance('backup')">
        立即备份
      </Button>
    </div>
    <label class="setting">每日自动备份<Switch v-model="c.autoBackup" /></label>
    <div class="setting">
      保留份数 <CountField v-model="c.retain" label="保留份数" :min="1" :max="100" />
    </div>
    <small>备份包含本地统计、报告和配置，不包含系统单独保护的凭证。超出保留数量会在下一次备份时清理最旧副本。</small>
    <div v-if="state.backups.length" class="scroll copies">
      <div
        v-for="name in showAll ? state.backups : state.backups.slice(0, 3)"
        :key="name"
        class="row"
      >
        <strong>{{ backupTime(name) }}</strong><small class="grow">{{ name }}</small>
        <Button variant="outline" :disabled="busy" @click="maintenance('preview', name)">
          预览恢复
        </Button>
      </div>
    </div>
    <Button
      v-if="state.backups.length > 3"
      variant="link"
      :aria-expanded="showAll"
      @click="showAll = !showAll"
    >
      {{ showAll ? '收起备份' : '查看全部备份' }}
    </Button>
    <div v-if="restore" class="preview" role="region" aria-label="恢复预览">
      <strong>恢复预览 · {{ restore.name }}</strong>
      <p>
        {{ restore.info.map(x => `${kinds[x.kind] || x.kind} ${x.n}`).join(' · ') || '空数据库' }}
      </p>
      <div class="toolbar">
        <Button
          variant="outline"
          class="danger"
          :disabled="busy"
          @click="maintenance('restore', restore.name)"
        >
          确认恢复
        </Button><Button variant="outline" @click="restore = undefined">
          取消
        </Button>
      </div>
    </div>
  </section>
  <ConfigurationTransfer />
  <section class="panel stack">
    <h2>索引与日志</h2>
    <div class="setting">
      <span>重建提交索引<small>重新扫描项目，仓库较多时可能需要一些时间。</small></span>
      <Button variant="outline" :disabled="busy" @click="sync(true)">
        重建索引
      </Button>
    </div>
    <div class="setting">
      <span>清空本地索引<small>清空后需重新索引。已删除仓库的明细可能无法找回。</small></span><Button variant="outline" class="danger" :disabled="busy" @click="maintenance('index')">
        <Trash2 />清空索引
      </Button>
    </div>
    <div class="setting">
      <span>清除执行记录<small>永久删除所有历史任务日志和 AI 调用记录。</small></span><Button variant="outline" class="danger" :disabled="busy" @click="maintenance('logs')">
        <Trash2 />清空日志
      </Button>
    </div>
  </section>
</template>
