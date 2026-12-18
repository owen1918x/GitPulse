<script setup lang="ts">
import type { Stats } from '@gitpulse/shared';
import { day } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { useNow } from '@vueuse/core';
import { FolderGit2, History, Plus, RefreshCw, Search } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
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
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { detailsHidden } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import ProjectInspector from './components/ProjectInspector.vue';
import ProjectList from './components/ProjectList.vue';
import ProjectSettingsDialog from './components/ProjectSettingsDialog.vue';
import ScanDialog from './components/ScanDialog.vue';
import WorktreeDialog from './components/WorktreeDialog.vue';
import { useProjects } from './composables/useProjects';

const { state } = useApp();
const { projects, groups, sync, when } = useProjects();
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
const now = useNow({ interval: 30000 });
const today = computed(() => day(now.value, state.config.zone));
const { data, error } = useQuery({
  queryKey: computed(() => ['project-today', today.value, revision.value]),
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
      reset();
      selected.value = id;
      detailsHidden.value = false;
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="desktop-page repo">
    <div class="page-head">
      <h1>项目管理</h1>
      <span class="badge">{{ projects.length }}</span><span class="grow" />
      <div class="toolbar">
        <Button variant="ghost" aria-label="同步记录" title="同步记录" @click="showLog = true">
          <History :size="15" />
        </Button>
        <Button v-if="projects.length" variant="outline" @click="sync()">
          <RefreshCw :size="15" />全部同步
        </Button>
        <Button @click="scanner?.openScan()">
          <Plus :size="16" />添加项目
        </Button>
      </div>
    </div>
    <DetailSplit>
      <div class="listing">
        <div class="toolbar">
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
              {{ m }}
            </Button>
          </SelectionRail>
          <span class="grow" />
          <label class="query"><Search :size="15" /><Input
            v-model="search"
            type="search"
            placeholder="搜索项目或分组"
            aria-label="搜索项目名称、路径、标签或分组"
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
        </div>
        <p v-if="error || (data && data.status !== '完整')" class="warning">
          {{ error?.message || data?.warnings[0] || data?.status }}
        </p>
        <ProjectList
          v-if="current"
          :stats="stats"
          :projects="visible"
          :selected="current.id"
          @select="
            selected = $event;
            detailsHidden = false;
          "
        />
        <div v-else class="empty panel">
          <FolderGit2 :size="32" />
          <h3>{{ projects.length ? '没有匹配项目' : '从本地目录添加项目' }}</h3>
          <p>
            {{
              projects.length
                ? '尝试其他名称或分组。'
                : '递归查找 Git 仓库，预览并选择要统计的项目。'
            }}
          </p>
          <Button v-if="projects.length" variant="outline" @click="reset">
            清除筛选
          </Button>
          <Button v-else @click="scanner?.openScan()">
            扫描本地目录
          </Button>
        </div>
      </div>
      <template #detail>
        <ProjectInspector
          v-if="current"
          :key="current.id"
          :project="current"
          @edit="settings?.edit(current)"
          @inspect="worktree?.inspect(current)"
        />
        <p v-else class="muted">
          选择项目后查看统计配置与提交记录
        </p>
      </template>
    </DetailSplit>
    <ScanDialog ref="scanner" /><ProjectSettingsDialog ref="settings" /><WorktreeDialog
      ref="worktree"
    />
    <Dialog v-model:open="showLog">
      <DialogContent>
        <DialogTitle>同步记录</DialogTitle>
        <DialogDescription>
          {{ logs.length ? '最近的项目同步和重建记录' : '暂无同步记录' }}
        </DialogDescription>
        <div v-for="(log, i) in logs" :key="i" class="toolbar">
          <span class="muted">{{ when(log.time) }}</span><b>{{ log.type }}</b>{{ log.message }}
        </div>
      </DialogContent>
    </Dialog>
  </div>
</template>

<style scoped>
.listing {
  padding: var(--page-y) var(--page-x);
  display: grid;
  gap: 18px;
  grid-template-columns: minmax(0, 1fr);
}
.badge {
  background: var(--soft);
  padding: 1px 7px;
  color: var(--sub);
  border-radius: 6px;
  font-size: 12px;
}
.listing .tab-strip {
  border: none;
  margin: 0;
  gap: 4px;
}
.listing .tab-strip button {
  border: 0;
  border-radius: 7px;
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
  border-radius: 7px;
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
  width: 185px;
  padding-left: 36px;
}
</style>
