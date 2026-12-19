<script setup lang="ts">
import { ArrowUpRight, Check, ChevronRight, Globe, ShieldCheck, Terminal } from 'lucide-vue-next';
import { computed } from 'vue';
import { Button } from '@/components/ui';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const { state, job, switchProvider, current, tab, tabs } = useAiWorkspace();
const saved = computed(() => state.config);
const projects = computed(() => state.projects.filter(p => p.enabled && !p.link));
const authorized = computed(() => projects.value.filter(p => p.ai));
function name(id: string) {
  const service = saved.value.providers.find(p => p.id === id);
  return service?.kind === 'Cursor' ? `${service.name}（已停用）` : service?.name || '未启用';
}
async function edit(id: string) {
  await switchProvider(id);
  tab.value = tabs[0];
}
</script>

<template>
  <div class="summary">
    <div class="toolbar">
      <h2>已保存的服务</h2>
      <span class="grow" /><small>{{ saved.providers.length }}</small>
    </div>
    <p v-if="!saved.providers.length" class="muted">
      暂无已保存的服务
    </p>
    <Button
      v-for="p in saved.providers"
      :key="p.id"
      class="service"
      variant="ghost"
      :disabled="!!job"
      @click="edit(p.id)"
    >
      <Globe v-if="p.kind === 'API'" /><Terminal v-else /><span class="grow ellipsis">{{ p.name }}<small class="ellipsis">{{ p.model || p.kind }}</small></span>
      <Check v-if="p.id === current && tab === tabs[0]" /><ChevronRight v-else />
    </Button>
    <hr>
    <h2>任务分配</h2>
    <dl>
      <dt>报告生成</dt>
      <dd>{{ name(saved.provider) }}</dd>
      <dt>提示词与风格</dt>
      <dd>
        {{
          saved.promptProvider
            ? name(saved.promptProvider)
            : saved.provider
              ? '跟随报告服务'
              : '未启用'
        }}
      </dd>
      <dt>备用服务</dt>
      <dd>{{ name(saved.fallback) }}</dd>
      <dt>单次调用预算</dt>
      <dd>{{ saved.budget }} 次</dd>
    </dl>
    <hr>
    <div class="toolbar">
      <ShieldCheck />
      <h2>项目授权</h2>
      <span class="grow" /><small>{{ authorized.length }} / {{ projects.length }}</small>
    </div>
    <div class="meter">
      <i :style="{ width: `${(authorized.length / Math.max(1, projects.length)) * 100}%` }" />
    </div>
    <p class="muted">
      {{ saved.aiMode }}模式 · 仅发送已授权项目的数据。
    </p>
    <RouterLink class="toolbar" to="/projects">管理项目权限<ArrowUpRight /></RouterLink>
  </div>
</template>

<style scoped>
.summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  font-size: 13px;
  min-width: 0;
}
hr {
  margin: 8px 0;
  border-color: var(--line);
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 14px;
}
dt {
  color: var(--sub);
}
dd {
  margin: 0;
  text-align: right;
  overflow-wrap: anywhere;
}
.summary button.service {
  width: 100%;
  padding: 6px;
  gap: 10px;
  text-align: left;
  color: var(--ink);
}
.service small {
  display: block;
}
a,
svg {
  color: var(--blue);
}
.meter {
  background: var(--soft);
  border-radius: 4px;
  overflow: hidden;
}
.meter i {
  display: block;
  height: 3px;
  background: var(--blue);
}
</style>
