<script setup lang="ts">
import type { Project, Stats } from '@gitpulse/shared';
import { day, period } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { useNow } from '@vueuse/core';
import {
  ArrowUpRight,
  CircleAlert,
  Files,
  Layers,
  Pin,
  PinOff,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-vue-next';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { post, revision, useApp } from '@/client';
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import { useLifecycle } from '../composables/useLifecycle';
import { useProjects } from '../composables/useProjects';
import ProjectWeek from './ProjectWeek.vue';

const props = defineProps<{ project: Project }>();
defineEmits<{ edit: [], inspect: [], remove: [] }>();
const { pin, busy } = useLifecycle();
const { sync, projects, when } = useProjects();
const { state } = useApp();
const router = useRouter();
const now = useNow({ interval: 30000 });
const main = computed(() => projects.value.find(p => p.id === props.project.link) ?? props.project);
const enabled = computed(() => props.project.enabled && main.value.enabled);
const branches = computed(() => new Set([...props.project.refs, ...props.project.selected]));
function additionalWarning(stats: Stats) {
  const { name, error } = props.project;
  return stats.warnings.find(message => !error || (message !== error && !message.startsWith(`${name}：${error}`)));
}
const range = computed(() => {
  const [from, to] = period('近七天', day(now.value, state.config.zone));
  return { from, to, ids: [main.value.id], people: [], team: '', group: '', tag: '' };
});
const today = computed(() => day(now.value, state.config.zone));
const { data, error, isPending } = useQuery({
  queryKey: computed(() => ['inspector', revision.value, main.value.id, today.value]),
  enabled,
  queryFn: () =>
    post<Stats>('/stats', {
      filter: { ...range.value, from: today.value },
      dimension: `project:${main.value.id}`,
      key: today.value,
      limit: 3,
    }),
  retry: false,
});
const clock = computed(
  () =>
    new Intl.DateTimeFormat('zh-CN', {
      timeZone: state.config.zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }),
);
function analyze() {
  router.push({ path: '/analytics', query: { project: main.value.id } });
}
function openFiles() {
  router.push({ path: '/files', query: { project: props.project.id } });
}
</script>

<template>
  <aside class="inspector" aria-label="项目详情">
    <header>
      <Layers :style="{ color: project.color }" :size="20" />
      <h2>{{ project.name }}</h2><Button v-if="!project.link" variant="ghost" uniform :title="project.pinned ? '取消置顶' : '置顶项目'" :aria-label="project.pinned ? '取消置顶' : '置顶项目'" :disabled="busy" @click="pin(project)">
        <PinOff v-if="project.pinned" /><Pin v-else />
      </Button>
      <Button variant="ghost" uniform :aria-label="`工作区 ${project.name}`" title="工作区变更" @click="$emit('inspect')">
        <Files :size="16" />
      </Button>
    </header>
    <p class="path" :title="project.path">
      {{ project.path }}
    </p>
    <p v-if="project.link" class="muted small">
      合并统计至 {{ main.name }}
    </p>
    <div class="controls">
      <Button variant="outline" :disabled="!project.enabled" @click="sync(project.id)">
        <RefreshCw :size="14" />同步
      </Button>
      <Button variant="outline" @click="$emit('edit')">
        <SlidersHorizontal :size="16" />项目设置
      </Button>
      <Button variant="ghost" uniform :disabled="busy" :title="project.link ? '移除仓库副本' : '移除项目'" :aria-label="project.link ? '移除仓库副本' : '移除项目'" @click="$emit('remove')">
        <Trash2 />
      </Button>
    </div>
    <div v-if="project.error" class="sync-error" role="status">
      <CircleAlert :size="15" />
      <div>
        {{ project.error }}
        <small v-if="project.last">上次成功 {{ when(project.last) }}</small>
      </div>
    </div>
    <Tabs default-value="概览">
      <TabsList class="inspector-tabs" aria-label="项目信息">
        <TabsTrigger v-for="tab in ['概览', '分支', '规则', '近七天']" :key="tab" :value="tab">
          {{ tab }}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="概览">
        <h3>统计配置</h3>
        <p class="pair">
          统计分组<span>{{ main.group || '未分组' }}</span>
        </p>
        <p class="pair">
          参与统计<span>{{ enabled ? '已启用' : '已停用' }}</span>
        </p>
        <p class="pair">
          分支范围<span>{{
            project.selected.length ? `${project.selected.length} 个指定分支` : '本地与远程'
          }}</span>
        </p>
        <p class="pair">
          AI 访问<span>{{
            project.deep && project.ai ? '允许差异' : project.ai ? '允许分析' : '未授权'
          }}</span>
        </p>
        <section>
          <h3>今日提交</h3>
          <p v-if="!enabled" class="muted">
            已停用统计
          </p>
          <p v-else-if="isPending" class="muted" role="status">
            正在读取提交…
          </p>
          <p v-else-if="error || !data || data.status === '不可用'" class="muted" role="status">
            {{ error?.message || (data && additionalWarning(data)) || '今日统计不可用' }}
          </p>
          <template v-else>
            <p v-if="additionalWarning(data)" class="warning">
              {{ additionalWarning(data) }}
            </p>
            <p v-if="!data.rows.length" class="muted">
              {{ data.status === '完整' ? '今天暂无有效提交' : '当前索引中暂无今日提交' }}
            </p>
            <p v-for="r in data.rows" :key="r.hash" class="snapshot">
              <small>{{ clock.format(r.ts * 1000) }}<code>{{ r.hash.slice(0, 7) }}</code></small>
              {{ r.subject }}
            </p>
          </template>
        </section>
      </TabsContent>
      <TabsContent value="近七天">
        <ProjectWeek v-if="enabled" :range="range" :additional-warning="additionalWarning" />
        <p v-else class="muted">
          已停用统计
        </p>
      </TabsContent>
      <TabsContent value="分支">
        <p class="pair">
          当前分支<span>{{ project.branch || '—' }}</span>
        </p>
        <p class="pair">
          获取远程分支<span>{{ project.sync ? '已开启' : '已关闭' }}</span>
        </p>
        <section>
          <p v-if="!branches.size" class="muted">
            暂无分支记录，可同步后查看。
          </p>
          <p v-for="branch in branches" :key="branch" class="pair branch">
            {{ branch.replace('refs/heads/', '本地 / ').replace('refs/remotes/', '远程 / ') }}
            <span :class="{ invalid: !project.refs.includes(branch) }">{{
              !project.refs.includes(branch)
                ? '失效'
                : !project.selected.length || project.selected.includes(branch)
                  ? '计入'
                  : '排除'
            }}</span>
          </p>
        </section>
      </TabsContent>
      <TabsContent value="规则">
        <p class="pair">
          参与统计<span>{{ project.enabled ? '是' : '否' }}</span>
        </p>
        <p class="pair">
          分组<span>{{ project.group || '未分组' }}</span>
        </p>
        <p class="pair">
          标签<span>{{ project.tags || '无' }}</span>
        </p>
        <section>
          <h3>附加文件过滤规则</h3>
          <p class="rules muted">
            {{ main.ignore || '无' }}
          </p>
          <Button variant="link" @click="$emit('edit')">
            编辑项目设置
          </Button>
        </section>
      </TabsContent>
    </Tabs>
    <footer>
      <Button variant="link" @click="openFiles">
        项目文件<ArrowUpRight :size="14" />
      </Button>
      <Button variant="link" :disabled="!enabled" @click="analyze">
        查看分析<ArrowUpRight :size="14" />
      </Button>
    </footer>
  </aside>
</template>

<style scoped>
.inspector {
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.7;
  font-variant-numeric: tabular-nums;
  --space: 16px;
}
:root[data-density='compact'] .inspector {
  --space: 12px;
}
header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 9px;
}
h2 {
  font-size: 17px;
  line-height: 1.4;
}
h3 {
  font-size: 13px;
}
.path {
  font-size: 12px;
  color: var(--sub);
  user-select: text;
  line-height: 1.55;
}
.controls {
  display: grid;
  grid-template-columns: 2fr 3fr auto;
  gap: 8px;
  margin-top: var(--space);
}
.controls button {
  padding-inline: 6px;
}
.sync-error {
  margin-top: var(--space);
  display: flex;
  gap: 7px;
  font-size: 12px;
}
.sync-error svg {
  margin-top: 3px;
}
.sync-error small {
  display: block;
}
.sync-error,
.branch span.invalid {
  color: var(--danger);
}
.inspector .inspector-tabs {
  display: flex;
  width: 100%;
  justify-content: space-between;
  padding: 0;
  gap: 4px;
  margin: var(--space) 0;
  background: transparent;
  border-radius: 0;
  border-bottom: var(--hairline) solid var(--color-border);
}
.inspector-tabs button:focus-visible {
  outline-offset: -2px;
}
.inspector-tabs button[data-slot] {
  border: none;
  border-radius: 0;
  padding: 4px 3px 8px;
  font-size: 13px;
}
.inspector-tabs button[data-state='active'] {
  background: transparent;
  box-shadow: inset 0 -2px var(--blue);
  font-weight: 600;
}
[role='tabpanel']:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 4px;
}
.pair {
  display: flex;
  gap: 10px;
  justify-content: space-between;
  margin-top: calc(var(--space) / 2);
  color: var(--sub);
}
.pair span {
  color: var(--ink);
  max-width: 60%;
  text-align: right;
}
.branch span {
  flex-shrink: 0;
}
.rules {
  white-space: pre-wrap;
  user-select: text;
}
section,
footer {
  border-top: var(--hairline) solid var(--color-border);
  padding-top: var(--space);
  margin-top: var(--space);
}
footer {
  padding-top: 8px;
  text-align: right;
}
.snapshot {
  padding-block: 6px;
}
.snapshot + .snapshot {
  border-top: var(--hairline) solid var(--color-border-subtle);
}
.snapshot small {
  display: flex;
  justify-content: space-between;
  color: var(--sub);
}
@media (prefers-reduced-motion: no-preference) {
  [role='tabpanel'] {
    animation: reveal 0.12s ease-out;
  }
  @keyframes reveal {
    from {
      opacity: 0;
    }
  }
}
</style>
