<script setup lang="ts">
import {
  ChartNoAxesColumn,
  Database,
  LoaderCircle,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-vue-next';
import { onBeforeUnmount, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ready } from '@/client';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui';
import { moveCategoryFocus } from '@/components/ui/categoryFocus';
import { isSettingsLink, settingsLink, settingsOpen } from '@/layouts/desktop';
import { active, focusUpdates } from '@/layouts/updateCheck';
import { confirm as confirmAction } from '@/services/dialog';
import DataMaintenance from './components/DataMaintenance.vue';
import GeneralPreferences from './components/GeneralPreferences.vue';
import PrivacySettings from './components/PrivacySettings.vue';
import StatisticsRules from './components/StatisticsRules.vue';
import { providePreferences } from './composables/usePreferences';

const tabs = ['基础设置', '统计规则', '数据管理', '隐私与权限'];
const icons = [SlidersHorizontal, ChartNoAxesColumn, Database, ShieldCheck];
const { tab, busy, save, dirty, discard } = providePreferences(tabs, 'settings');

watch(
  focusUpdates,
  (focus) => {
    if (focus)
      tab.value = '基础设置';
  },
  { immediate: true },
);
// The dialog stays mounted after its first open and may open before the config arrives.
watch(settingsOpen, (open) => {
  if (open)
    discard();
  else
    settingsLink.value = { seq: settingsLink.value.seq };
});
watch(() => settingsLink.value.seq, () => {
  const linked = tabs.find(x => x === settingsLink.value.tab);
  if (linked)
    tab.value = linked;
});
watch(ready, (loaded) => {
  if (loaded && !dirty.value)
    discard();
});

async function requestClose() {
  if (active.value === 'install')
    return false;
  if (dirty.value) {
    const ok = await confirmAction('离开后未保存的设置将丢失。', '放弃本次设置？', '放弃修改', true);
    if (!ok)
      return false;
    discard();
  }
  settingsOpen.value = false;
  return true;
}

// Links inside the dialog (for example to AI management) navigate the page behind it, while the page
// itself may rewrite its own query at any time; only the former should close the dialog.
let linkClicked = false;
function onBodyClick(event: MouseEvent) {
  if (!(event.target instanceof Element) || !event.target.closest('a[href]'))
    return;
  linkClicked = true;
  setTimeout(() => linkClicked = false, 300);
}
onBeforeUnmount(useRouter().beforeEach((to, from) => {
  if (!settingsOpen.value || isSettingsLink(to) || to.redirectedFrom?.path === '/settings')
    return;
  if (!linkClicked && to.path === from.path)
    return;
  linkClicked = false;
  return requestClose();
}));

function onOpenChange(next: boolean) {
  if (!next)
    void requestClose();
  else
    settingsOpen.value = true;
}
</script>

<template>
  <Dialog :open="settingsOpen" @update:open="onOpenChange">
    <DialogContent class="settings-modal" :show-close="false">
      <DialogTitle class="sr-only">
        系统设置
      </DialogTitle>
      <DialogDescription class="sr-only">
        管理桌面外观、统计规则、数据备份与隐私权限
      </DialogDescription>

      <!-- The section styles are scoped here: DialogContent is portalled and doesn't carry this component's scope id. -->
      <div class="settings-dialog-shell settings system" @click.capture="onBodyClick">
        <aside class="settings-dialog-sidebar">
          <div class="settings-sidebar-top">
            <button
              type="button"
              class="settings-close-btn"
              aria-label="关闭设置"
              title="关闭设置"
              @click="requestClose"
            >
              <X :size="16" />
            </button>
          </div>
          <div
            role="group"
            class="settings-nav"
            aria-label="设置分组"
            @keydown="moveCategoryFocus"
          >
            <button
              v-for="(item, index) in tabs"
              :key="item"
              type="button"
              class="settings-nav-item"
              :aria-pressed="tab === item"
              @click="tab = item"
            >
              <component :is="icons[index]" :size="16" />
              <span>{{ item }}</span>
            </button>
          </div>
          <p class="settings-font-notice">
            中文界面字体使用 HarmonyOS Sans
          </p>
        </aside>

        <section class="settings-dialog-content">
          <header class="settings-dialog-header">
            <h1>{{ tab }}</h1>
            <div class="toolbar">
              <template v-if="dirty">
                <small role="status">有未保存的更改</small>
                <Button variant="outline" :disabled="busy" @click="discard">
                  <Undo2 :size="15" />撤销更改
                </Button>
              </template>
              <Button
                v-if="dirty || tab !== '隐私与权限'"
                :disabled="busy || !dirty"
                @click="save"
              >
                <LoaderCircle v-if="busy" :size="15" class="spin" />
                <Save v-else :size="15" />
                保存设置
              </Button>
            </div>
          </header>

          <div :key="`${tab}-${settingsLink.seq}`" class="settings-dialog-body preferences-body scrollbar-on-hover" :inert="busy" :aria-busy="busy">
            <GeneralPreferences v-if="tab === '基础设置'" />
            <StatisticsRules v-else-if="tab === '统计规则'" />
            <DataMaintenance v-else-if="tab === '数据管理'" />
            <PrivacySettings v-else />
          </div>
        </section>
      </div>
    </DialogContent>
  </Dialog>
</template>

<style scoped src="./preferences.css"></style>

<style scoped src="./system.css"></style>

<style scoped>
.settings-dialog-shell {
  display: grid;
  grid-template-columns: minmax(190px, 240px) minmax(0, 1fr);
  height: 100%;
  min-height: 0;
  background: var(--color-surface);
}

.settings-dialog-sidebar {
  display: flex;
  flex-direction: column;
  padding: 12px 10px;
  background: var(--color-token-bg-fog);
  border-right: var(--hairline) solid var(--color-border);
  min-height: 0;
}

.settings-sidebar-top {
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}

.settings-close-btn {
  width: 28px;
  height: 28px;
  min-height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--app-color-icon-secondary);
}

.settings-close-btn:hover {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--app-color-icon-primary);
}

.settings-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.settings-nav-item {
  width: 100%;
  height: 34px;
  min-height: 34px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--color-sidebar-text);
  justify-content: flex-start;
  font-size: var(--text-sm);
  font-weight: var(--font-ui-weight);
  gap: 10px;
}

.settings-nav-item:hover {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text);
}

.settings-nav-item[aria-pressed='true'] {
  background: var(--alpha-08);
  color: var(--color-text-emphasis);
  font-weight: var(--font-weight-medium);
}

.settings-font-notice {
  margin: auto 10px 0;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.settings-dialog-content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.settings-dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 24px 28px 12px;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
  flex-shrink: 0;
}

.settings-dialog-header h1 {
  margin: 0;
  font-size: var(--text-heading-app);
  font-weight: var(--font-weight-normal);
  line-height: 1.25;
  letter-spacing: -0.025em;
}

.settings-dialog-body {
  /* Rendered outside the app shell, so the page spacing variables the section styles use are set here. */
  --page-x: 28px;
  --page-y: 20px;
  flex: 1;
  min-height: 0;
}

/* Outranks the task page's narrow-window `overflow: visible`; the dialog itself clips overflow. */
.settings-dialog-shell .settings-dialog-body {
  overflow: auto;
  padding-bottom: 28px;
}

@media (max-width: 720px) {
  .settings-dialog-shell {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .settings-dialog-sidebar {
    border-right: 0;
    border-bottom: var(--hairline) solid var(--color-border);
  }
  .settings-nav {
    flex-direction: row;
    overflow-x: auto;
  }
  .settings-nav-item {
    width: auto;
    flex-shrink: 0;
    white-space: nowrap;
  }
  .settings-dialog-header {
    padding: 12px 16px;
  }
  .settings-dialog-body {
    --page-x: 16px;
  }
}
@media (max-width: 480px) {
  .settings-nav {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
  }
  .settings-nav-item {
    justify-content: center;
    padding: 0 2px;
  }
  .settings-nav-item svg {
    display: none;
  }
}
</style>
