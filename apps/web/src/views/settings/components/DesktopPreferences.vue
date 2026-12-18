<script setup lang="ts">
import { useColorMode } from '@vueuse/core';
import { Monitor } from 'lucide-vue-next';
import { ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, Input, SelectField, Switch } from '@/components/ui';
import { density, desktop, desktopInfo } from '@/layouts/desktop';

import SystemHealth from './SystemHealth.vue';

const theme = useColorMode({ emitAuto: true });
const { notify } = useApp();
const shortcut = ref('');
const busy = ref(false);
watch(desktopInfo, v => (shortcut.value = v?.shortcut || ''), { immediate: true });
async function configure(quitOnClose: boolean, keys: string) {
  if (!desktop?.configure || busy.value)
    return;
  busy.value = true;
  try {
    await desktop.configure({ quitOnClose, shortcut: keys.trim() });
    desktopInfo.value = await desktop.getAppInfo();
    notify('已更新桌面偏好');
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
  <section class="panel stack">
    <h2><Monitor class="symbol" />桌面与外观</h2>
    <label class="setting">外观<SelectField
      v-model="theme"
      aria-label="外观"
      :options="[
        { label: '跟随系统', value: 'auto' },
        { label: '浅色', value: 'light' },
        { label: '深色', value: 'dark' },
      ]"
    /></label>
    <label class="setting">信息密度<SelectField
      v-model="density"
      aria-label="信息密度"
      :options="[
        { label: '标准', value: 'standard' },
        { label: '紧凑', value: 'compact' },
      ]"
    /></label>
    <template v-if="desktopInfo && desktop?.configure">
      <label class="setting">关闭主窗口时退出应用<Switch
        :disabled="busy"
        :model-value="desktopInfo.quitOnClose"
        @update:model-value="configure($event, desktopInfo.shortcut)"
      /></label>
      <label class="setting">快速记录快捷键<Input
        v-model="shortcut"
        class="grow"
        placeholder="留空禁用"
        aria-label="快速记录快捷键"
      /></label>
      <small>例如 Ctrl+Shift+N。清空后应用可禁用全局快捷键。</small>
      <Button
        variant="outline"
        :disabled="busy || shortcut === desktopInfo.shortcut"
        @click="configure(desktopInfo.quitOnClose, shortcut)"
      >
        应用快捷键
      </Button>
    </template>
    <small>桌面与外观设置单独保存，仅在本机生效。</small>
    <SystemHealth v-if="desktop?.health" :shortcut-dirty="busy || shortcut !== desktopInfo?.shortcut" />
  </section>
</template>
