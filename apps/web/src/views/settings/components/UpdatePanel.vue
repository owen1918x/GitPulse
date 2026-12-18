<script setup lang="ts">
import type { HealthReport } from '@/layouts/desktop';
import { useStorage } from '@vueuse/core';
import { AlertCircle, ArrowDownToLine, Clock3, ExternalLink, RefreshCw } from 'lucide-vue-next';
import { computed } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Switch } from '@/components/ui';
import { desktopInfo } from '@/layouts/desktop';
import { active, autoCheck, availableVersion as available, clearReminder, deferred, failure, remindLater, update } from '@/layouts/updateCheck';
import { confirm } from '@/services/dialog';
import UpdateMeter from './UpdateMeter.vue';
import VersionNotes from './VersionNotes.vue';

const props = defineProps<{ data: HealthReport, dirty: boolean }>();
const installing = computed(() => active.value === 'install');
onBeforeRouteLeave(() => !installing.value);
const dismissed = useStorage('gitpulse-dismissed-recovery', 0);
function dismissRecovery() {
  if (failure.value)
    failure.value = '';
  else
    dismissed.value = props.data.updateTime || -1;
}
const recovery = computed(() => {
  if (failure.value)
    return failure.value;
  if (dismissed.value === (props.data.updateTime || -1))
    return '';
  if (props.data.lastUpdate === 'rolled-back')
    return '新版未通过启动检查，已回滚到原版本。';
  if (props.data.lastUpdate === 'failed')
    return '上次更新未完成，请检查网络、磁盘空间和应用目录的写入权限。';
  return '';
});

async function install() {
  const version = available.value;
  if (!await confirm(
    '请先保存所有窗口的工作。下载并校验通过后，GitPulse 将退出、安装更新并自动重启。',
    `安装 GitPulse ${version}？`,
    '安装并重启',
  )) {
    return;
  }
  if (version && available.value === version && !props.dirty && props.data.autoInstall)
    await update('install');
}
</script>

<template>
  <div class="toolbar">
    <strong class="grow">GitPulse {{ desktopInfo?.version }}</strong>
    <Button v-if="data.signedUpdates" variant="outline" :disabled="!!active" @click="update('check')">
      <RefreshCw :class="{ spin: active === 'check' }" />
      {{ active === 'check' ? '正在检查…' : '检查更新' }}
    </Button>
    <Button v-else variant="outline" @click="update('releases')">
      GitHub 发行页 <ExternalLink />
    </Button>
  </div>
  <label v-if="data.signedUpdates" class="setting">启动时检查更新（每天一次）<Switch v-model="autoCheck" aria-label="启动时检查更新" /></label>
  <section v-if="recovery" role="alert" class="recovery">
    <AlertCircle />
    <div>
      <strong>{{ failure ? '更新操作失败' : '更新恢复' }}</strong>
      <p>{{ recovery }}</p>
      <p v-if="data.signedUpdates">
        可重新检查更新，或从发行页下载完整安装包。手动安装前请备份数据并退出 GitPulse。
      </p>
      <Button v-if="data.signedUpdates" size="sm" variant="outline" :disabled="!!active" @click="update('check')">
        重新检查
      </Button>
      <Button size="sm" variant="link" @click="dismissRecovery">
        知道了
      </Button>
    </div>
  </section>
  <p v-else-if="data.lastUpdate === 'installed'" class="muted">
    上次更新已成功安装
  </p>
  <div :class="{ candidate: available }">
    <div v-if="available" class="toolbar">
      <strong class="grow" role="status">发现新版本 {{ available }}</strong>
      <Button variant="link" :disabled="!!active" @click="deferred ? clearReminder() : remindLater()">
        <Clock3 />{{ deferred ? '已延后 1 小时 · 取消提醒' : '稍后提醒（1 小时）' }}
      </Button>
    </div>
    <VersionNotes />
    <UpdateMeter v-if="active === 'download'" />
    <div v-if="available" class="toolbar">
      <Button v-if="data.autoInstall" :disabled="!!active || dirty" @click="install">
        更新并重启
      </Button>
      <Button variant="outline" :disabled="!!active" @click="update('download')">
        <ArrowDownToLine />下载完整安装包
      </Button>
    </div>
    <p v-if="available && data.autoInstall && dirty" class="muted">
      请先保存或撤销设置更改。
    </p>
  </div>
  <div v-if="data.signedUpdates && (available || recovery)">
    <Button variant="link" :disabled="!!active" @click="update('releases')">
      GitHub 发行页 <ExternalLink />
    </Button>
  </div>
  <Dialog :open="installing">
    <DialogContent :show-close="false" @escape-key-down.prevent @interact-outside.prevent>
      <DialogTitle>正在更新 GitPulse {{ available }}</DialogTitle>
      <DialogDescription>校验通过后将自动重启，请保持应用运行。</DialogDescription>
      <UpdateMeter />
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.candidate,
.recovery {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  background: var(--side);
  border-radius: var(--rad);
  animation: pop 180ms var(--ease-out);
}
.candidate > .toolbar:first-child strong {
  color: var(--blue);
}
.recovery {
  grid-template-columns: auto minmax(0, 1fr);
}
.recovery > svg {
  color: var(--red);
  width: 16px;
  height: 20px;
}
.recovery p {
  margin-block: 5px;
  color: var(--sub);
  overflow-wrap: anywhere;
}
.recovery button {
  margin-top: 5px;
}
</style>
