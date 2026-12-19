<script setup lang="ts">
import type { Project } from '@gitpulse/shared';
import { day } from '@gitpulse/shared';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Button } from '@/components/ui';
import ProjectDialog from './ProjectDialog.vue';

const { state, post, refresh, notify } = useApp();
const router = useRouter();
const work = ref<Project>();
const content = ref('');
async function inspect(p: Project) {
  const data = await post<{ text: string }>('/inspect', { id: p.id });
  work.value = p;
  content.value = data.text;
}
async function toNote() {
  if (!work.value)
    return;
  const date = day(Date.now(), state.config.zone);
  await post('/notes/save', {
    id: '',
    date,
    time: new Date().toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: state.config.zone,
    }),
    category: '开发',
    pid: work.value.id,
    text: `工作区变更（尚未提交）\n${content.value}`,
  });
  await refresh();
  work.value = undefined;
  notify('已加入工作记录');
}
defineExpose({ inspect });
</script>

<template>
  <ProjectDialog
    :open="!!work"
    :title="`${work?.name ?? ''} · 工作区变更`"
    description="左列为暂存区，右列为工作区，?? 表示未跟踪。以下变更不计入提交量。"
    @close="work = undefined"
  >
    <pre>{{ content || '工作区干净' }}</pre>
    <template #footer>
      <Button
        v-if="work"
        variant="outline"
        @click="router.push({ path: '/files', query: { project: work.id } }); work = undefined"
      >
        在项目文件中查看
      </Button>
      <Button v-if="content" variant="default" @click="toNote">
        加入工作记录
      </Button>
    </template>
  </ProjectDialog>
</template>

<style scoped src="../project-common.css"></style>

<style scoped>
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
