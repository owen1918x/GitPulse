<script setup lang="ts">
import type { Project, Stats } from '@gitpulse/shared';
import { day, period } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { useNow } from '@vueuse/core';
import {
  ArrowUpRight,
  Files,
  FolderOpen,
  Layers,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-vue-next';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { post, revision, useApp } from '@/client';
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import { useProjects } from '../composables/useProjects';
import ProjectWeek from './ProjectWeek.vue';

const props = defineProps<{ project: Project }>();
defineEmits<{ edit: [], inspect: [] }>();
const { sync, projects } = useProjects();
const { state, filter } = useApp();
const router = useRouter();
const now = useNow({ interval: 30000 });
const main = computed(() => projects.value.find(p => p.id === props.project.link) ?? props.project);
const range = computed(() => {
  const [from, to] = period('近七天', day(now.value, state.config.zone));
  return { from, to, ids: [main.value.id], people: [], team: '', group: '', tag: '' };
});
const today = computed(() => day(now.value, state.config.zone));
const { data, error, isPending } = useQuery({
  queryKey: computed(() => ['inspector', revision.value, main.value.id, today.value]),
  enabled: computed(() => main.value.enabled && props.project.enabled),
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
  Object.assign(filter, range.value);
  router.push('/analytics');
}
</script>

<template>
  <aside class="inspector" aria-label="项目详情">
    <div class="toolbar">
      <Layers class="tile" :style="{ color: project.color }" :size="44" /><span
        class="grow"
      /><Button
        variant="ghost"
        :aria-label="`工作区 ${project.name}`"
        title="工作区变更"
        @click="$emit('inspect')"
      >
        <Files :size="16" />
      </Button>
    </div>
    <h2>{{ project.name }}</h2>
    <p class="muted small">
      <FolderOpen :size="15" /> {{ project.path }}
    </p>
    <div class="toolbar controls">
      <Button variant="outline" @click="sync(project.id)">
        <RefreshCw :size="14" />同步
      </Button>
      <Button variant="outline" @click="$emit('edit')">
        <SlidersHorizontal :size="16" />项目设置
      </Button>
    </div>
    <p v-if="project.error" class="warning">
      {{ project.error }}
    </p>
    <p v-if="project.link" class="muted small">
      合并统计至 {{ main.name }}
    </p>
    <Tabs default-value="概览">
      <TabsList class="inspector-tabs" aria-label="项目信息">
        <TabsTrigger v-for="tab in ['概览', '分支', '规则', '近七天']" :key="tab" :value="tab">
          {{ tab }}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="概览">
        <h3>统计配置</h3>
        <p class="pair">
          项目分组<span>{{ project.group || '未分组' }}</span>
        </p>
        <p class="pair">
          参与统计<span>{{ project.enabled && main.enabled ? '已启用' : '已停用' }}</span>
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
        <div class="actions">
          <h3>今日提交</h3>
          <p v-if="!project.enabled || !main.enabled" class="muted">
            已停用统计
          </p>
          <p v-else-if="isPending" class="muted">
            加载中…
          </p>
          <p v-else-if="error || !data || data.status === '不可用'" class="warning">
            {{ error?.message || data?.warnings[0] || '暂无可用统计' }}
          </p>
          <template v-else>
            <p v-if="data.warnings.length" class="warning">
              {{ data.warnings[0] }}
            </p>
            <p v-if="!data.rows.length" class="muted">
              今天暂无有效提交
            </p>
            <p v-for="r in data.rows" :key="r.hash" class="snapshot">
              <small>{{ clock.format(r.ts * 1000) }} · {{ r.hash.slice(0, 7) }}</small>{{ r.subject }}
            </p>
          </template>
        </div>
      </TabsContent><TabsContent value="近七天">
        <ProjectWeek v-if="project.enabled && main.enabled" :range="range" />
        <p v-else>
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
        <div class="branches">
          <p
            v-for="branch in new Set([...project.refs, ...project.selected])"
            :key="branch"
            class="pair"
          >
            {{ branch.replace('refs/heads/', '本地 / ').replace('refs/remotes/', '远程 / ') }}
            <span>{{
              !project.refs.includes(branch)
                ? '失效'
                : !project.selected.length || project.selected.includes(branch)
                  ? '计入'
                  : '排除'
            }}</span>
          </p>
        </div>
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
        <p>附加文件过滤规则</p>
        <p class="rules muted">
          {{ main.ignore || '无' }}
        </p>
        <Button variant="link" @click="$emit('edit')">
          编辑项目设置
        </Button>
      </TabsContent>
    </Tabs>
    <div class="toolbar actions">
      <Button variant="outline" :disabled="!project.enabled || !main.enabled" @click="analyze">
        查看分析<ArrowUpRight :size="14" />
      </Button>
    </div>
  </aside>
</template>

<style scoped>
.inspector {
  overflow-wrap: anywhere;

  font-size: 13px;
}
.tile {
  background: color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 11px;
  padding: 10px;
}
.controls {
  margin-top: 18px;
}
.controls button {
  flex: 1;
}
.small svg {
  display: inline;
  vertical-align: middle;
  margin-right: 5px;
}
.snapshot {
  margin-top: 15px;
  line-height: 1.7;
}
.snapshot small {
  display: block;
}
.inspector h2 {
  margin: 12px 0 6px;
  font-size: 20px;
}
.inspector .inspector-tabs {
  display: flex;
  width: 100%;
  padding: 0;
  gap: 16px;
  margin: 19px 0;
  background: transparent;
  border-radius: 0;
  border-bottom: 1px solid var(--line);
}
.inspector-tabs button[data-slot] {
  border: none;
  border-radius: 0;
  padding: 0 0 7px;
  font-size: 13px;
}
.inspector-tabs button[data-state='active'] {
  box-shadow: inset 0 -2px var(--ink);
  font-weight: 550;
}
.pair {
  display: flex;
  gap: 12px;
  justify-content: space-between;
  margin: 10px 0;
  color: var(--sub);
}
.pair span {
  color: var(--ink);
  max-width: 65%;
  text-align: right;
}
.branches {
  max-height: 35vh;
  overflow: auto;
}
.rules {
  white-space: pre-wrap;
  max-height: 30vh;
  overflow: auto;
}
.actions {
  border-top: 1px solid var(--line);
  padding-top: 20px;
  margin-top: 18px;
}
@media (prefers-reduced-motion: no-preference) {
  .inspector,
  [role='tabpanel'] {
    animation: reveal 0.2s ease-out;
  }
  @keyframes reveal {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }
}
</style>
