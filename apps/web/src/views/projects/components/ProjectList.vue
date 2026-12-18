<script setup lang="ts">
import type { Project, Stats } from '@gitpulse/shared';
import { useNow } from '@vueuse/core';
import { formatDistanceToNowStrict } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Check, CircleAlert, FolderGit2, GitBranch, Layers, Link2 } from 'lucide-vue-next';
import { useProjects } from '../composables/useProjects';

defineProps<{ projects: Project[], selected: string, stats?: Stats['projects'] }>();
defineEmits<{ select: [id: string] }>();
const { when, duplicate, projects: allProjects } = useProjects();
const now = useNow({ interval: 30000 });
function relative(last: number) {
  return now.value.getTime() - last < 60000
    ? '刚刚'
    : formatDistanceToNowStrict(last, { locale: zhCN, addSuffix: true });
}
function caption(p: Project) {
  if (p.link)
    return `已关联 · ${allProjects.value.find(q => q.id === p.link)?.name || '主项目'}`;
  const copy = duplicate(p);
  if (copy && !copy.link)
    return `疑似副本 · ${copy.name}`;
  return [p.group, p.tags].filter(Boolean).join(' · ') || p.path;
}
</script>

<template>
  <div class="table-list">
    <div class="tr labels">
      <span>项目名称</span><span>当前分支</span><span>今日提交</span><span>最近同步</span>
    </div>
    <article v-for="p in projects" :key="p.id">
      <button
        class="tr"
        :aria-pressed="selected === p.id"
        :title="p.path"
        @click="$emit('select', p.id)"
      >
        <span><component
          :is="p.link ? Link2 : p.group ? Layers : FolderGit2"
          :style="{ color: p.color }"
          :size="18"
        /><span class="name"><b>{{ p.name }}</b><small>{{ caption(p) }}</small><span v-if="caption(p) !== p.path" class="sr-only">{{ p.path }}</span></span></span>
        <code :title="p.branch"><GitBranch :size="14" /><span>{{ p.branch || '—' }}</span></code>
        <span :title="p.link ? '合并统计至主项目' : undefined">{{
          p.link ? '关联副本' : (stats?.[p.id]?.count ?? '—')
        }}</span>
        <span :title="p.error || when(p.last)">
          <template v-if="!p.enabled">已停用</template>
          <template v-else-if="p.error"><CircleAlert class="problem" :size="14" />同步失败</template>
          <template v-else-if="p.signature"><Check class="success" :size="14" /><span v-if="p.last" class="sr-only">已索引</span>{{ p.last ? relative(p.last) : '已索引' }}</template>
          <template v-else>等待同步</template>
        </span>
      </button>
    </article>
  </div>
</template>

<style scoped>
.table-list {
  container-type: inline-size;
  min-width: 0;
}
.tr {
  display: grid;
  grid-template-columns: 36% 24% 17% 23%;
  text-align: left;
  align-items: center;
  width: 100%;
  gap: 0;
  border: none;
  border: 1px solid transparent;
  border-radius: 7px;
  min-height: 56px;
  font-size: 12px;
  padding: 0 13px;
  color: var(--sub);
  font-weight: 400;
}
.tr > span,
.tr code {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}
.tr > span:last-child {
  white-space: nowrap;
}
.tr > span:first-child {
  gap: 13px;
  padding-right: 12px;
}
.tr svg {
  flex: none;
}
.name {
  min-width: 0;
}
.tr b,
.tr small,
code span {
  display: block;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}
.tr b {
  font-weight: 550;
  color: var(--ink);
  font-size: 13.5px;
}
.tr small {
  margin-top: 3px;
  font-size: 12px;
}
.tr code {
  font-size: 12px;
  background: none;
  padding: 0;
}
.labels {
  min-height: 36px;
  margin-bottom: 6px;
  background: var(--side);
}
.tr[aria-pressed='true'] {
  background: color-mix(in srgb, var(--blue) 10%, var(--paper));
  border-color: color-mix(in srgb, var(--blue) 18%, transparent);
}
.problem {
  color: #bc792b;
}
.success {
  color: var(--green);
}
@media (prefers-reduced-motion: no-preference) {
  button.tr {
    transition:
      background-color 0.16s,
      box-shadow 0.18s;
  }
  button.tr svg {
    transition: transform 0.18s;
  }
  button.tr:hover > span:first-child svg {
    transform: translateY(-2px);
  }
}
@media (max-width: 1050px) {
  .table-list {
    max-height: 320px;
    overflow: auto;
  }
  .labels {
    position: sticky;
    top: 0;
    z-index: 1;
  }
}
html[data-density='compact'] button.tr {
  min-height: 48px;
}
.tr > span:first-child svg {
  padding: 7px;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: color-mix(in srgb, currentColor 10%, transparent);
}
@container (max-width:380px) {
  .tr > span:nth-child(3),
  .tr > span:nth-last-child(2) {
    display: none;
  }
  .table-list .tr {
    grid-template-columns: minmax(0, 1fr) 94px;
  }
}
@container (max-width:520px) {
  .tr {
    grid-template-columns: 1fr 66px 94px;
  }
  .tr code,
  .labels span:nth-child(2) {
    display: none;
  }
}
</style>
