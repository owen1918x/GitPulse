<script setup lang="ts">
import type { Stats } from '@gitpulse/shared';
import { day, upstreamCycle } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { useNow } from '@vueuse/core';
import { CheckSquare, FolderGit2, History, Plus, RefreshCw, Search } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { post, revision, useApp } from '@/client';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  SelectField,
} from '@/components/ui';
import EmptyState from '@/components/ui/EmptyState.vue';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { detailsHidden } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import ProjectBatch from './components/ProjectBatch.vue';
import ProjectInspector from './components/ProjectInspector.vue';
import ProjectList from './components/ProjectList.vue';
import ProjectRemoval from './components/ProjectRemoval.vue';
import ProjectSettingsDialog from './components/ProjectSettingsDialog.vue';
import ScanDialog from './components/ScanDialog.vue';
import WorktreeDialog from './components/WorktreeDialog.vue';
import { useProjects } from './composables/useProjects';

const { state, notify } = useApp();
const { projects, groups, sync, when } = useProjects();
const removal = ref<InstanceType<typeof ProjectRemoval>>();
const scanner = ref<InstanceType<typeof ScanDialog>>();
const settings = ref<InstanceType<typeof ProjectSettingsDialog>>();
const worktree = ref<InstanceType<typeof WorktreeDialog>>();
const showLog = ref(false);
const search = ref('');
const group = ref('');
watch(groups, (values) => {
  if (group.value && !values.includes(group.value))
    group.value = '';
});
const mode = ref('全部项目');
const route = useRoute();
const router = useRouter();
const now = useNow({ interval: 30000 });
const today = computed(() => day(now.value, state.config.zone));
const { data, error, isPending, isPlaceholderData } = useQuery({
  queryKey: computed(() => ['project-today', today.value, revision.value]),
  // Keep the active selection stable while a background task refreshes today's stats.
  placeholderData: (previous, query) => query?.queryKey[1] === today.value ? previous : undefined,
  enabled: computed(() => projects.value.length > 0),
  queryFn: () =>
    post<Stats>('/stats', {
      filter: {
        from: today.value,
        to: today.value,
        ids: [],
        people: [],
        team: '',
        tag: '',
        group: '',
      },
      summary: true,
    }),
  retry: false,
});
const stats = computed(() => (data.value?.status === '不可用' ? undefined : data.value?.projects));
const selected = ref('');
const logs = computed(() => state.logs.filter(l => /^(?:同步|重建)/.test(l.message)));
const errors = computed(() => projects.value.filter(p => p.error).length);
const visible = computed(() =>
  projects.value.filter(
    p =>
      (mode.value === '全部项目'
        || (mode.value === '同步异常' ? p.error : p.enabled && !p.link && stats.value?.[p.id]?.count))
      && (!group.value || group.value === p.group)
      && [p.path, p.name, p.tags, p.branch, p.group]
        .join(' ')
        .toLowerCase()
        .includes(search.value.trim().toLowerCase()),
  ),
);
const emptyTitle = computed(() => {
  if (mode.value === '今日活跃' && !stats.value)
    return '暂时无法读取今日统计';
  if (search.value.trim() || group.value)
    return '没有匹配项目';
  return mode.value === '今日活跃' ? '今日暂无活跃项目' : '暂无同步异常';
});
const batch = ref(false);
const checked = ref<string[]>([]);
const searchLabel = ref<HTMLLabelElement>();
const listing = ref<HTMLElement>();
async function startBatch() {
  batch.value = true;
  await nextTick();
  listing.value?.querySelector<HTMLElement>('.batch-bar button:not(:disabled)')?.focus();
}
function finishBatch() {
  if (!batch.value)
    return;
  batch.value = false;
  checked.value = [];
  void nextTick(() => listing.value?.querySelector<HTMLElement>('.start-batch')?.focus());
}
function check(id: string) {
  checked.value = checked.value.includes(id)
    ? checked.value.filter(value => value !== id)
    : [...checked.value, id];
}
watch(visible, (list) => {
  const ids = new Set(list.map(p => p.id));
  checked.value = checked.value.filter(id => ids.has(id));
});
const current = computed(
  () => visible.value.find(p => p.id === selected.value) ?? visible.value[0],
);
function reset() {
  mode.value = '全部项目';
  search.value = '';
  group.value = '';
}
watch(
  () => route.query.id,
  (id) => {
    if (typeof id === 'string') {
      finishBatch();
      reset();
      selected.value = id;
      detailsHidden.value = false;
    }
  },
  { immediate: true },
);
// `?id=<project>&link=<main>` or `&upstream=<base>` opens the project's settings with the relation
// proposed; saving stays with the user.
watch(
  [() => route.query.link, () => route.query.upstream, () => projects.value.length],
  async ([link, upstream, count]) => {
    const field = typeof link === 'string' ? 'link' : typeof upstream === 'string' ? 'upstream' : undefined;
    if (!field || !count)
      return;
    const { link: _, upstream: __, ...query } = route.query;
    await router.replace({ query });
    const project = projects.value.find(p => p.id === query.id);
    if (!project)
      return;
    const target = projects.value.find(p => p.id === (field === 'link' ? link : upstream));
    const open = !!target && target.id !== project.id && target.enabled && !target.link && !project.link;
    const valid = field === 'link'
      ? open && !projects.value.some(p => p.link === project.id)
      : open && !upstreamCycle(projects.value, project.id, target!.id);
    await nextTick();
    settings.value?.edit(project, valid ? { [field]: target!.id } : {});
    if (!valid && field === 'link')
      notify('无法自动选择主项目，请在“关联主项目”中手动选择');
    else if (!valid)
      notify(project.link ? '副本沿用主项目的上游设置，请在主项目中设置' : '无法自动选择上游项目，请在“上游项目”中手动选择');
  },
  { immediate: true },
);
// Retain a deep link until the view no longer represents its selected project.
watch([selected, search, mode, group, batch, detailsHidden], () => {
  if (route.path !== '/projects' || !route.query.id)
    return;
  if (selected.value !== route.query.id || search.value || mode.value !== '全部项目'
    || group.value || batch.value || detailsHidden.value) {
    const query = { ...route.query };
    delete query.id;
    void router.replace({ query });
  }
});
</script>

<template>
  <div class="desktop-page repo">
    <div class="page-head">
      <h1>项目管理</h1>
      <span class="badge">{{ projects.length }}</span><span class="grow" />
      <div class="toolbar">
        <Button v-if="state.removedProjects?.length" variant="link" @click="removal?.show()">
          已移除 · {{ state.removedProjects.length }}
        </Button><Button variant="ghost" uniform aria-label="同步记录" title="同步记录" @click="showLog = true">
          <History :size="15" />
        </Button>
        <Button v-if="projects.length && !batch" variant="outline" :disabled="!projects.some(p => p.enabled)" @click="sync()">
          <RefreshCw :size="15" />全部同步
        </Button>
        <Button @click="scanner?.openScan()">
          <Plus :size="16" />添加项目
        </Button>
      </div>
    </div>
    <DetailSplit>
      <div ref="listing" class="listing">
        <div class="toolbar filters">
          <SelectionRail class="tab-strip" aria-label="项目筛选">
            <Button
              v-for="m in [
                '全部项目',
                '今日活跃',
                ...(errors || mode === '同步异常' ? ['同步异常'] : []),
              ]"
              :key="m"
              variant="outline"
              :aria-pressed="mode === m"
              @click="mode = m"
            >
              {{ m }}<small v-if="m === '同步异常'" class="danger">{{ errors }}</small>
            </Button>
          </SelectionRail>
          <span class="grow" />
          <label ref="searchLabel" class="query"><Search :size="15" /><Input
            v-model="search"
            type="search"
            placeholder="搜索项目、分支或路径"
            aria-label="搜索项目名称、分支、路径、标签或分组"
            @keydown.esc="search = ''"
          /></label>
          <SelectField
            v-if="groups.length"
            v-model="group"
            aria-label="项目分组"
            :options="[
              { value: '', label: '全部分组' },
              ...groups.map(g => ({ label: g, value: g })),
            ]"
          />
          <Button v-if="projects.length && !batch" class="start-batch" variant="outline" @click="startBatch">
            <CheckSquare />批量管理
          </Button>
        </div>
        <ProjectBatch v-if="batch" v-model="checked" :visible="visible" :refreshing="mode === '今日活跃' && isPlaceholderData" @done="finishBatch" />
        <div v-if="projects.length && (error || (data && data.status !== '完整'))" class="warning" role="status">
          <details v-if="data?.warnings.length && !error">
            <summary>今日统计{{ data.status === '部分完整' ? '不完整' : data.status }} · {{ data.warnings.length }} 条提示</summary>
            <p v-for="(warning, i) in data.warnings" :key="i">
              {{ warning }}
            </p>
          </details>
          <template v-else>
            {{ error?.message || data?.status }}
          </template>
        </div>
        <ProjectList
          v-if="current"
          :stats="stats"
          :projects="visible"
          :batch="batch"
          :checked="checked"
          :selected="current.id"
          @check="check"
          @select="
            selected = $event;
            detailsHidden = false;
          "
        />
        <EmptyState
          v-else-if="!projects.length"
          :icon="FolderGit2"
          title="从本地目录添加项目"
          description="扫描后可预览 Git 仓库，选择要统计的项目。"
        >
          <Button variant="outline" @click="scanner?.openScan()">
            扫描本地目录
          </Button>
        </EmptyState>
        <EmptyState v-else-if="mode === '今日活跃' && isPending" kind="loading" title="正在查询今日提交…" />
        <EmptyState
          v-else
          :icon="search.trim() || group ? Search : FolderGit2"
          :title="emptyTitle"
        >
          <Button variant="outline" @click="reset(); searchLabel?.control?.focus()">
            清除筛选
          </Button>
        </EmptyState>
      </div>
      <template #detail>
        <ProjectInspector
          v-if="current"
          :key="current.id"
          :project="current"
          @remove="removal?.show(current)" @edit="settings?.edit(current)"
          @inspect="worktree?.inspect(current)"
        />
        <p v-else class="muted">
          选择项目后查看统计配置与提交记录
        </p>
      </template>
    </DetailSplit>
    <ProjectRemoval ref="removal" /><ScanDialog ref="scanner" @removed="removal?.show()" /><ProjectSettingsDialog ref="settings" /><WorktreeDialog
      ref="worktree"
    />
    <Dialog v-model:open="showLog">
      <DialogContent>
        <template #header>
          <DialogTitle>同步记录</DialogTitle>
          <DialogDescription>
            {{ logs.length ? '最近的项目同步和重建记录' : '暂无同步记录' }}
          </DialogDescription>
        </template>
        <ol v-if="logs.length" class="history">
          <li v-for="(log, i) in logs" :key="i">
            <small>{{ when(log.time) }} · {{ log.type }}</small>
            <p>{{ log.message }}</p>
          </li>
        </ol>
      </DialogContent>
    </Dialog>
  </div>
</template>

<style scoped>
.listing {
  padding: var(--page-y) var(--page-x);
  display: grid;
  gap: 14px;
  container-type: inline-size;
  grid-template-columns: minmax(0, 1fr);
}
.badge {
  padding: 1px 2px;
  color: var(--sub);
  border-radius: var(--radius-sm);
  font-size: 12px;
}
.listing .tab-strip {
  border: none;
  margin: 0;
  gap: 4px;
}
.listing .tab-strip button {
  border: 0;
  border-radius: var(--radius-md);
  padding: 5px 11px;
  height: 32px;
  box-shadow: none;
}
.listing .tab-strip button[aria-pressed='true'] {
  background: var(--accent);
  color: var(--blue);
}
.listing .tab-strip::before {
  height: 100%;
  background: var(--accent);
  border-radius: var(--radius-md);
}
.query {
  position: relative;
  display: flex;
  align-items: center;
  max-width: 100%;
}
.query svg {
  position: absolute;
  left: 12px;
  color: var(--sub);
}
.query input {
  width: 202px;
  padding-left: 36px;
}
.filters :deep([data-slot='select-trigger']) {
  max-width: 140px;
  height: 32px;
}
.filters .query svg {
  pointer-events: none;
}
.warning {
  overflow-wrap: anywhere;
}
.warning summary {
  cursor: var(--cursor-interaction);
}
.history {
  margin: 0;
  padding: 0;
}
.history li {
  padding-block: 12px;
  border-bottom: var(--hairline) solid var(--color-border);
  overflow-wrap: anywhere;
}
.history li:first-child {
  padding-top: 0;
}
.history li:last-child {
  border-bottom: none;
  padding-bottom: 0;
}
@container (max-width: 760px) {
  .filters .tab-strip {
    flex-basis: 100%;
  }
  .filters > .grow {
    display: none;
  }
  .query {
    flex: 1 1 155px;
  }
  .query input {
    width: 100%;
  }
}
</style>
