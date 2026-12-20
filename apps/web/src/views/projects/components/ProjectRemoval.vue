<script setup lang="ts">
import type { Project } from '@gitpulse/shared';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, SelectField } from '@/components/ui';
import { confirm as confirmAction } from '@/services/dialog';
import { useLifecycle } from '../composables/useLifecycle';
import ProjectDialog from './ProjectDialog.vue';

const { state } = useApp();
const { busy, change } = useLifecycle();
const open = ref(false);
const current = ref<Project>();
const successor = ref('');
const copies = computed(() => state.projects.filter(p => p.link === current.value?.id));
const removed = computed(() => state.removedProjects ?? []);
const choices = computed(() => [...copies.value.map(p => ({ label: p.name, value: p.id, description: p.path })), { value: '', label: '移除整个项目及所有关联副本' }]);
function show(p?: Project) {
  current.value = p;
  successor.value = p ? copies.value[0]?.id || '' : '';
  open.value = true;
}
async function remove() {
  if (!current.value)
    return;
  if (await change({ action: 'remove', id: current.value.id, successor: successor.value, whole: !successor.value }))
    open.value = false;
}
async function handle(p: Project, action: 'restore' | 'purge') {
  const grouped = removed.value.filter(item => item.link === p.id);
  if (action === 'purge' && !await confirmAction(`将清除「${p.name}」${grouped.length ? `及 ${grouped.length} 个副本` : ''} 的本地索引和项目配置，无法撤销。磁盘仓库、报告及工作记录保留。`, '彻底清除项目？', '彻底清除', true))
    return;
  if (await change({ action, id: p.id }) && !removed.value.length)
    open.value = false;
}
defineExpose({ show });
</script>

<template>
  <ProjectDialog :open="open" :title="current ? current.link ? '移除仓库副本' : '移除项目' : '已移除项目'" :description="current ? '移除后将停止同步与统计，可在已移除项目中恢复。磁盘仓库不会删除。' : '恢复时沿用原有配置和索引。关联副本需要主仓库在项目列表中。'" @close="!busy && (open = false)">
    <template v-if="current">
      <strong>{{ current.name }}</strong><small>{{ current.path }}</small>
      <template v-if="copies.length">
        <label>选择接替的主仓库，或移除整个项目</label>
        <SelectField v-model="successor" aria-label="接替的主仓库" :options="choices" :disabled="busy" />
        <small v-if="successor">置顶和历史关联将保留。新主仓库仅保留双方均已许可的 AI 权限。</small>
      </template>
    </template>
    <div v-else class="archive">
      <div v-for="p in removed" :key="p.id" class="row">
        <div><strong>{{ p.name }}{{ p.link ? ' · 副本' : '' }}</strong><small>{{ p.path }}</small></div>
        <Button variant="outline" :disabled="busy || !!p.link && removed.some(item => item.id === p.link)" @click="handle(p, 'restore')">
          恢复
        </Button>
        <Button variant="link" class="danger" :disabled="busy" @click="handle(p, 'purge')">
          彻底清除
        </Button>
      </div>
    </div>
    <template #footer>
      <Button variant="outline" :disabled="busy" @click="open = false">
        {{ current ? '取消' : '关闭' }}
      </Button>
      <Button v-if="current" variant="outline" tone="danger" :disabled="busy" @click="remove">
        {{ successor ? '更换主仓库并移除' : '确认移除' }}
      </Button>
    </template>
  </ProjectDialog>
</template>

<style scoped>
.archive {
  max-height: 48vh;
  overflow: auto;
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 6px;
  align-items: center;
  border-bottom: var(--hairline) solid var(--color-border);
  padding-block: 10px;
}
small,
strong {
  display: block;
  overflow-wrap: anywhere;
}
small {
  color: var(--sub);
}
strong {
  font-size: 14px;
  font-weight: 550;
}
</style>
