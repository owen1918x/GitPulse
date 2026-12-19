<script setup lang="ts">
import { RotateCcw } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { Button } from '@/components/ui';
import { moveCategoryFocus } from '@/components/ui/categoryFocus';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { detailsHidden, isSettingsLink } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import { useAiReadiness } from '@/services/aiReadiness';
import { confirm as confirmAction } from '@/services/dialog';
import AiHistory from './components/AiHistory.vue';
import AiInspector from './components/AiInspector.vue';
import AiReadiness from './components/AiReadiness.vue';
import InputAuthorization from './components/InputAuthorization.vue';
import ModelResponse from './components/ModelResponse.vue';
import ProviderSettings from './components/ProviderSettings.vue';
import { provideAiWorkspace } from './composables/useAiWorkspace';

const { tab, tabs, current, job, c, key, dirty, detect, detecting }
  = provideAiWorkspace();
const readiness = useAiReadiness();
const route = useRoute();
const router = useRouter();
const content = ref<HTMLElement>();
watch([tab, current], () => {
  content.value?.closest('.split-body')?.scrollTo(0, 0);
});
const changed = computed(() => dirty.value || !!key.value);
onBeforeRouteLeave(
  to =>
    isSettingsLink(to)
    || !(changed.value || job.value)
    || confirmAction('离开会放弃未保存的修改，并停止正在进行的连接测试。', '离开 AI 管理？', '离开', true),
);
watch(job, (value) => {
  if (value)
    detailsHidden.value = false;
});
async function select(name: string) {
  if (tab.value === name || job.value)
    return;
  if (
    key.value
    && !(await confirmAction('切换分类会清空尚未保存的密钥。', '切换分类？', '切换', true))
  ) {
    return;
  }
  tab.value = name;
}
watch(() => route.query.tab, async (name) => {
  if (typeof name !== 'string')
    return;
  if (['提示词', '写作偏好'].includes(name)) {
    void router.replace('/reports?templates=1');
    return;
  }
  const renamed = name === '输入与授权' ? '数据与隐私' : name;
  if (tabs.includes(renamed))
    await select(renamed);
  if (route.query.tab !== tab.value)
    void router.replace({ query: { ...route.query, tab: tab.value } });
}, { immediate: true });
watch(tab, (name) => {
  if (route.query.tab !== name)
    void router.replace({ query: { ...route.query, tab: name } });
});
</script>

<template>
  <div class="ai desktop-page">
    <div class="page-head">
      <div class="toolbar">
        <h1>AI 管理</h1>
        <span class="muted" role="status">{{
          job
            ? '正在测试连接'
            : changed
              ? '有未保存的更改'
              : !readiness.configured
                ? '可选功能，尚未配置'
                : readiness.ready
                  ? `AI 可用 · ${c.providers.length} 个模型服务`
                  : 'AI 需处理'
        }}</span>
      </div>
      <Button v-if="tab === tabs[0]" variant="outline" :disabled="detecting || !!job" @click="detect">
        <RotateCcw :class="{ spin: detecting }" />{{
          detecting ? '检测中…' : '检测本机 Agent'
        }}
      </Button>
    </div>
    <DetailSplit>
      <div ref="content" class="ai-content">
        <AiReadiness v-if="readiness.configured" />
        <SelectionRail class="tab-strip" aria-label="AI 设置分类" @keydown="moveCategoryFocus">
          <button
            v-for="name in tabs"
            :key="name"
            :aria-pressed="tab === name"
            :disabled="!!job"
            @click="select(name)"
          >
            {{ name }}
          </button>
        </SelectionRail>
        <div :key="tab" class="workspace-content">
          <ProviderSettings v-if="tab === tabs[0]" />
          <InputAuthorization v-else-if="tab === tabs[1]" />
          <AiHistory v-else />
        </div>
      </div>
      <template #detail>
        <ModelResponse /><AiInspector />
      </template>
    </DetailSplit>
  </div>
</template>

<style scoped src="./ai.css"></style>
