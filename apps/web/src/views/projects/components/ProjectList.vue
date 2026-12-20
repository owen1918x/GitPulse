<script setup lang="ts">
import type { Project, Stats } from '@gitpulse/shared';
import { pairKey } from '@gitpulse/shared';
import { useNow } from '@vueuse/core';
import { formatDistanceToNowStrict } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Check, CircleAlert, FolderGit2, GitBranch, Layers, Link2 } from 'lucide-vue-next';
import { computed } from 'vue';
import { useApp } from '@/client';
import { Checkbox } from '@/components/ui';
import { useProjects } from '../composables/useProjects';

const props = defineProps<{ batch: boolean, checked: string[], projects: Project[], selected: string, stats?: Stats['projects'] }>();
defineEmits<{ check: [id: string], select: [id: string] }>();
const { when, duplicate, projects: allProjects } = useProjects();
const { state } = useApp();
const now = useNow({ interval: 30000 });
function relative(last: number) {
  return now.value.getTime() - last < 60000
    ? '刚刚'
    : formatDistanceToNowStrict(last, { locale: zhCN, addSuffix: true });
}
function caption(p: Project) {
  if (p.link)
    return `已关联 · ${allProjects.value.find(q => q.id === p.link)?.name || '主项目'}`;
  if (p.upstream)
    return `派生自 · ${allProjects.value.find(q => q.id === p.upstream)?.name || '上游项目'}`;
  const copy = duplicate(p);
  if (copy && !copy.link && copy.upstream !== p.id && !state.config.separate.includes(pairKey(p.id, copy.id)))
    return `疑似副本 · ${copy.name}`;
  return [p.group, p.tags].filter(Boolean).join(' · ');
}
const rows = computed(() => props.projects.map(p => ({ p, info: caption(p) })));
const checkedIds = computed(() => new Set(props.checked));
function move(event: KeyboardEvent, direction: number) {
  const control = event.currentTarget as HTMLElement;
  const row = control.closest('article');
  const next = direction > 0 ? row?.nextElementSibling : row?.previousElementSibling;
  const selector = control.matches('[role="checkbox"]') ? '[role="checkbox"]' : '.project';
  next?.querySelector<HTMLElement>(selector)?.focus();
}
</script>

<template>
  <div class="table-list" :class="{ batch }">
    <div class="columns labels">
      <span>项目名称</span><span class="branch">当前分支</span><span class="count">今日提交</span><span>最近同步</span>
    </div>
    <article v-for="{ p, info } in rows" :key="p.id" :class="{ current: selected === p.id }">
      <Checkbox
        v-if="batch"
        :aria-label="`选择 ${p.name}`"
        :model-value="checkedIds.has(p.id)"
        @update:model-value="$emit('check', p.id)"
        @keydown.up.prevent="move($event, -1)"
        @keydown.down.prevent="move($event, 1)"
      />
      <button
        class="columns project"
        :aria-pressed="selected === p.id"
        :title="p.path"
        @click="$emit('select', p.id)"
        @keydown.up.prevent="move($event, -1)"
        @keydown.down.prevent="move($event, 1)"
      >
        <span class="identity">
          <component
            :is="p.link ? Link2 : p.group ? Layers : FolderGit2"
            :style="{ color: p.color }"
            :size="17"
          />
          <span class="name">
            <span class="headline"><b :title="p.name">{{ p.name }}</b><span v-if="info" class="info" :title="info">{{ info }}</span></span>
            <small><bdi dir="ltr">{{ p.path }}</bdi></small>
          </span>
        </span>
        <code class="branch" :title="p.branch"><GitBranch :size="14" /><span>{{ p.branch || '—' }}</span></code>
        <span class="count" :title="p.link ? '合并统计至主项目' : undefined">{{
          p.link ? '关联副本' : (stats?.[p.id]?.count ?? '—')
        }}</span>
        <span class="status" :title="p.error || when(p.last)">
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
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 23% 76px 92px;
  text-align: left;
  align-items: center;
  column-gap: 12px;
  padding: 0 10px;
  font-size: 12px;
  color: var(--sub);
  font-weight: 400;
  line-height: 18px;
}
.labels {
  min-height: 32px;
  background: var(--side);
  border-radius: var(--radius-sm);
}
article {
  display: flex;
  align-items: center;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
}
.batch article {
  padding-left: 10px;
}
.batch .labels {
  padding-left: 36px;
}
article:hover {
  background: var(--soft);
}
article.current {
  background: var(--accent);
  box-shadow: inset 2px 0 var(--blue);
}
button.project,
button.project:hover {
  background: transparent;
  border: none;
  border-radius: 0;
  min-width: 0;
  flex: 1;
  min-height: 55px;
  outline-offset: -2px;
  transform: none;
}
html[data-density='compact'] button.project {
  min-height: 47px;
}
.identity,
.headline,
.status,
code.branch {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 6px;
}
.identity {
  gap: 10px;
}
.project svg {
  flex: none;
  width: 14px;
  height: 14px;
}
.identity svg {
  width: 18px;
  height: 18px;
}
.name {
  min-width: 0;
}
.headline b,
.info,
small,
code span {
  display: block;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}
.headline b {
  font-weight: 550;
  color: var(--ink);
  font-size: 13px;
}
.info {
  max-width: 42%;
  font-size: 11px;
}
small {
  direction: rtl;
  text-align: left;
  margin-top: 2px;
  font-size: 12px;
}
code.branch {
  font-size: 12px;
  background: none;
  padding: 0;
}
.count {
  text-align: right;
  padding-right: 10px;
}
.status {
  white-space: nowrap;
}
.problem {
  color: var(--red);
}
.success {
  color: var(--green);
}
@media (max-width: 1050px) {
  .table-list {
    max-height: 320px;
    overflow: auto;
    scroll-padding-top: 32px;
  }
  .labels {
    position: sticky;
    top: 0;
    z-index: 1;
  }
}
@container (max-width: 550px) {
  .columns {
    grid-template-columns: minmax(0, 1fr) 64px 90px;
    column-gap: 8px;
  }
  .columns .branch {
    display: none;
  }
}
@container (max-width: 390px) {
  .columns {
    grid-template-columns: minmax(0, 1fr) 90px;
  }
  .count,
  .identity svg {
    display: none;
  }
}
</style>
