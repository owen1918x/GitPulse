<script setup lang="ts">
import type { HealthReport, UpdateAction } from '@/layouts/desktop';
import { onMounted, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Switch } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import { desktop, desktopInfo } from '@/layouts/desktop';
import { autoCheck } from '@/layouts/updateCheck';

const { notify } = useApp();
const data = ref<HealthReport>();
const available = ref('');
const busy = ref(false);
onMounted(async () => {
  data.value = await desktop?.health?.();
});
const sources = { service: '后台服务', renderer: '界面', gpu: '图形进程' };
const labels = {
  crash: '异常退出',
  unresponsive: '暂时无响应',
  recovered: '已恢复响应',
};
async function update(action: UpdateAction) {
  if (busy.value || !desktop?.update)
    return;
  busy.value = true;
  try {
    const version = await desktop.update(action);
    if (action === 'check') {
      available.value = version || '';
      if (!version)
        notify('当前已是最新版本');
    }
    if (action === 'download')
      notify('已校验安装包。请保存工作并退出应用后安装。');
  }
  catch (e) {
    notify(String(e), 'error');
  }
  finally {
    busy.value = false;
  }
}
</script>

<template>
  <div v-if="data" class="health">
    <div class="toolbar">
      <strong class="grow">GitPulse {{ desktopInfo?.version }}</strong>
      <Button v-if="data.signedUpdates" variant="outline" :disabled="busy" @click="update('check')">
        检查更新
      </Button>
      <Button v-else variant="outline" @click="update('releases')">
        GitHub 发行页 ↗
      </Button>
    </div>
    <label v-if="data.signedUpdates" class="setting">启动时检查更新（每天一次）<Switch v-model="autoCheck" aria-label="启动时检查更新" /></label>
    <Button v-if="available" :disabled="busy" @click="update('download')">
      下载并校验 {{ available }}
    </Button>
    <Disclosure>
      <template #title>
        本机诊断 · {{ data.entries.length }} 条
      </template>
      <p v-if="!data.entries.length">
        暂无异常记录
      </p>
      <p v-for="(entry, i) in data.entries.slice().reverse()" :key="i">
        {{ new Date(entry.time).toLocaleString() }} · {{ sources[entry.source] }} ·
        {{ labels[entry.event] }}
      </p>
    </Disclosure>
  </div>
</template>

<style scoped>
.health {
  display: grid;
  gap: 12px;
  border-top: 1px solid var(--line);
  padding-top: 16px;
  font-size: 13px;
}
</style>
