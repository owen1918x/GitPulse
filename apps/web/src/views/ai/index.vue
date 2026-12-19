<script setup lang="ts">
import { RotateCcw } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { Button } from '@/components/ui';
import { moveCategoryFocus } from '@/components/ui/categoryFocus';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { detailsHidden } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import { confirm as confirmAction } from '@/services/dialog';
import AiHistory from './components/AiHistory.vue';
import AiInspector from './components/AiInspector.vue';
import InputAuthorization from './components/InputAuthorization.vue';
import ModelResponse from './components/ModelResponse.vue';
import ProviderSettings from './components/ProviderSettings.vue';
import TemplateEditor from './components/TemplateEditor.vue';
import WritingPreferences from './components/WritingPreferences.vue';
import { provideAiWorkspace } from './composables/useAiWorkspace';

const { tab, tabs, current, job, mode, c, key, dirty, draft, template, detect, detecting }
  = provideAiWorkspace();
const content = ref<HTMLElement>();
watch([tab, current], () => {
  content.value?.closest('.split-body')?.scrollTo(0, 0);
});
const changed = computed(() => dirty.value || !!key.value || draft.value !== template.value.text);
onBeforeRouteLeave(
  () =>
    !(changed.value || job.value)
    || confirmAction('离开会放弃未保存的修改，并停止当前试运行。', '离开 AI 管理？', '离开', true),
);
watch(job, (value) => {
  if (value)
    detailsHidden.value = false;
});
async function select(name: string) {
  if (tab.value === name)
    return;
  if (
    key.value
    && !(await confirmAction('切换分类会清空尚未保存的密钥。', '切换分类？', '切换', true))
  ) {
    return;
  }
  tab.value = name;
}
</script>

<template>
  <div class="ai desktop-page">
    <div class="page-head">
      <div class="toolbar">
        <h1>AI 管理</h1>
        <span class="muted" role="status">{{
          job
            ? `正在执行 · ${mode}`
            : changed
              ? '有未保存的更改'
              : `${c.providers.length} 个模型服务`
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
          <TemplateEditor v-else-if="tab === tabs[2]" />
          <WritingPreferences v-else-if="tab === tabs[3]" />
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
