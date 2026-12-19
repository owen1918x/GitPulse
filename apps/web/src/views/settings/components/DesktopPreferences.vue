<script setup lang="ts">
import { useColorMode } from '@vueuse/core';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, Input, SelectField, Switch } from '@/components/ui';
import { density, desktop, desktopInfo, opaqueWindow } from '@/layouts/desktop';

import SystemHealth from './SystemHealth.vue';

const theme = useColorMode({ emitAuto: true });
const { notify } = useApp();
const shortcut = ref('');
const busy = ref(false);
const shortcutDirty = computed(() => shortcut.value.trim() !== (desktopInfo.value?.shortcut || ''));
watch(
  () => desktopInfo.value?.shortcut,
  v => (shortcut.value = v || ''),
  { immediate: true },
);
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
    <div class="section-title">
      <h2>桌面与外观</h2>
      <small>仅在本机生效</small>
    </div>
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
    <label v-if="desktop" class="setting">
      <span>窗口透明材质<small>开启原生 Mica / Vibrancy 透明层，关闭则切为纯色不透明。</small></span>
      <Switch
        :model-value="!opaqueWindow"
        @update:model-value="opaqueWindow = !$event"
      />
    </label>
    <template v-if="desktopInfo && desktop?.configure">
      <label class="setting">关闭主窗口时退出应用<Switch
        :disabled="busy"
        :model-value="desktopInfo.quitOnClose"
        @update:model-value="configure($event, desktopInfo.shortcut)"
      /></label>
      <div class="setting">
        <label for="shortcut">快速记录快捷键<small>示例 Ctrl+Shift+N，留空并应用即可禁用。</small></label>
        <div class="shortcut">
          <Input
            id="shortcut"
            v-model="shortcut"
            :disabled="busy"
            placeholder="留空禁用"
            aria-label="快速记录快捷键"
            @keydown.enter.prevent="
              shortcutDirty
                && configure(desktopInfo.quitOnClose, shortcut)
            "
          />
          <Button
            variant="outline"
            :disabled="busy || !shortcutDirty"
            @click="configure(desktopInfo.quitOnClose, shortcut)"
          >
            应用快捷键
          </Button>
        </div>
      </div>
    </template>

    <SystemHealth
      v-if="desktop?.health"
      :shortcut-dirty="busy || shortcutDirty"
    />
  </section>
</template>
