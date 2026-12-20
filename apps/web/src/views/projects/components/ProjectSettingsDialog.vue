<script setup lang="ts">
import type { Project } from '@gitpulse/shared';
import { upstreamCycle } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox, Input, SelectField, Textarea } from '@/components/ui';
import Disclosure from '@/components/ui/Disclosure.vue';
import SuggestionInput from '@/components/ui/SuggestionInput.vue';
import { confirmDiffSharing } from '@/services/aiConsent';
import { confirm as confirmAction } from '@/services/dialog';
import { useProjects } from '../composables/useProjects';
import { pathKey, under } from '../paths';
import ProjectColor from './ProjectColor.vue';
import ProjectDialog from './ProjectDialog.vue';

const { projects, groups, sync, old } = useProjects();
const { state, post, refresh, notify, save } = useApp();
const editing = ref<Project>();
const linkOptions = computed(() => [
  { label: '独立统计', value: '' },
  ...projects.value
    .filter(
      p => p.id !== editing.value?.id && ((!p.link && p.enabled) || p.id === editing.value?.link),
    )
    .map(p => ({ value: p.id, label: p.name, description: p.path })),
]);
const upstreamOptions = computed(() => {
  const current = editing.value?.upstream ?? '';
  const options = projects.value
    .filter(p => p.id !== editing.value?.id && !p.link && (p.enabled || p.id === current) && !upstreamCycle(projects.value, editing.value?.id ?? '', p.id))
    .map(p => ({ value: p.id, label: p.name, description: p.path }));
  // A stored upstream that has since become invalid stays visible; the service drops it on save.
  if (current && !options.some(o => o.value === current)) {
    const stale = projects.value.find(p => p.id === current);
    const main = stale?.link ? projects.value.find(p => p.id === stale.link) : undefined;
    const note = main && options.some(o => o.value === main.id) ? `保存时改为主项目 ${main.name}` : '已失效，保存时清除';
    options.push({ value: current, label: `${stale?.name ?? '已移除的项目'}（${note}）`, description: '' });
  }
  return [{ label: '无', value: '', description: '' }, ...options];
});
const nameOf = (id: string) => projects.value.find(p => p.id === id)?.name ?? id;
// Saved copies (e.g. worktrees with local branches) are not re-checked; only a newly chosen main project is.
const divergence = ref<{ id: string, main: string, own?: number, failed?: boolean }>();
const linkCheck = computed(() => {
  const e = editing.value;
  const info = divergence.value;
  return e?.link && info?.id === e.id && info.main === e.link ? info : undefined;
});
const canDerive = computed(() => !!editing.value?.link && !upstreamCycle(projects.value, editing.value.id, editing.value.link));
watch(() => [editing.value?.id, editing.value?.link] as const, async ([id, main]) => {
  if (!id || !main || main === old(editing.value!)?.link || (divergence.value?.id === id && divergence.value.main === main))
    return;
  divergence.value = { id, main };
  const result = await post<{ own: number } | { unknown: true }>('/projects/own-commits', { id, main }).catch(() => undefined);
  if (editing.value?.id !== id || editing.value.link !== main)
    return;
  divergence.value = !result ? { id, main, failed: true } : 'own' in result ? { id, main, own: result.own } : { id, main };
});
function useUpstream() {
  const e = editing.value;
  if (!e?.link || !canDerive.value)
    return;
  e.upstream = e.link;
  e.link = '';
}
const saving = ref(false);
const verifying = ref(false);
const newLocation = ref('');
function edit(p: Project, proposal: Partial<Pick<Project, 'link' | 'upstream'>> = {}) {
  newLocation.value = '';
  divergence.value = undefined;
  editing.value = { ...p, ...proposal, selected: p.selected.slice() };
}
async function relocate() {
  const p = editing.value;
  const location = newLocation.value.trim();
  if (!p || !location || verifying.value || saving.value)
    return;
  verifying.value = true;
  try {
    const repositories = await post<Project[]>('/scan', { roots: [location] });
    if (editing.value !== p || newLocation.value.trim() !== location)
      return;
    const repo = repositories.find(item => pathKey(item.path) === pathKey(location));
    if (!repo)
      throw new Error('请填写新仓库根目录的绝对路径');
    if (projects.value.some(q => pathKey(q.path) === pathKey(repo.path)))
      throw new Error('此目录已在项目列表中，请先检查关联设置');
    if (p.remote && repo.remote && p.remote !== repo.remote)
      throw new Error('远程仓库地址不同，请单独添加此项目');
    if (
      !await confirmAction(
        [
          '请核实新目录确实属于同一项目。保存后保留原项目 ID 和报告，重新统计新目录的分支，关闭 AI 授权。',
          p.path,
          `→ ${repo.path}`,
          `原远程：${p.remote || '无'}`,
          `新远程：${repo.remote || '无'}`,
        ].join('\n'),
        '切换项目目录？',
        '选择新目录',
      )
    ) {
      return;
    }
    Object.assign(p, {
      path: repo.path,
      refs: repo.refs,
      common: repo.common,
      remote: repo.remote,
      branch: repo.branch,
      latest: repo.latest,
      ai: false,
      deep: false,
      sync: false,
    });
    newLocation.value = '';
    notify('已选择新目录，请核对分支和远程同步设置后保存');
  }
  finally {
    verifying.value = false;
  }
}
async function update() {
  const p = editing.value;
  if (!p || !p.name.trim() || saving.value || verifying.value)
    return;
  if (
    p.ai
    && p.deep
    && !old(p)?.deep
    && !await confirmDiffSharing(p.name)
  ) {
    return;
  }
  saving.value = true;
  try {
    if (!p.ai)
      p.deep = false;
    const moved = old(p)?.path !== p.path;
    await post('/projects', [p]);
    if (moved && p.enabled)
      await post('/sync', { ids: [p.id] });
    if (p.enabled)
      state.config.excluded = state.config.excluded.filter(r => !under(p.path, r));
    else if (!state.config.excluded.includes(p.path))
      state.config.excluded.push(p.path);
    await save();
    if (editing.value === p)
      editing.value = undefined;
    await refresh();
    notify('项目设置已保存');
  }
  finally {
    saving.value = false;
  }
}
defineExpose({ edit });
</script>

<template>
  <ProjectDialog
    :open="!!editing"
    title="项目设置"
    :description="editing?.path ?? ''"
    @close="editing = undefined"
  >
    <div v-if="editing" class="settings-body" :inert="saving" :aria-busy="saving">
      <Disclosure v-if="editing.error">
        <template #title>
          项目已移动？重新绑定目录
        </template>
        <div class="toolbar">
          <Input v-model="newLocation" placeholder="新仓库根目录的绝对路径" class="grow" /><Button
            variant="outline"
            :disabled="!newLocation.trim() || verifying"
            @click="relocate"
          >
            验证并选择
          </Button>
        </div>
      </Disclosure>
      <div class="grid2">
        <label>显示名称<Input v-model="editing.name" /></label>
        <label>分组<SuggestionInput v-model="editing.group" :options="groups" /></label>
        <label>标签<Input v-model="editing.tags" placeholder="逗号分隔" /></label>
        <ProjectColor v-model="editing.color" />
      </div>
      <label v-if="!editing.link">共享工单空间（可选）<Input v-model="editing.issueSpace" maxlength="80" placeholder="仅共用同一编号体系的项目填写相同名称" /></label>
      <label>项目描述与业务背景<Textarea v-model="editing.description" rows="2" /></label>
      <fieldset>
        <legend>统计与同步</legend>
        <div class="toolbar">
          <label class="check"><Checkbox v-model="editing.enabled" />参与统计</label>
          <label class="check"><Checkbox v-model="editing.sync" />获取远程分支</label>
        </div>
      </fieldset>
      <div class="association">
        <label>关联主项目<SelectField
          v-model="editing.link"
          aria-label="关联主项目"
          :options="linkOptions"
          :disabled="projects.some(p => p.link === editing?.id)"
        /></label>
        <small class="muted">仅用于同一仓库的多份本地副本，例如 worktree 或重复克隆。关联后并入主项目统计，按提交哈希去重，使用主项目过滤规则，不再单独出现在项目选择中。</small>
        <div v-if="linkCheck?.own" class="warning diverged" role="status">
          <p>有 {{ linkCheck.own }} 条提交不在 {{ nameOf(editing.link) }} 中，这个仓库可能是基于它的二次开发。关联为副本后，它不能再在报告和统计中单独选择，这些提交会算在 {{ nameOf(editing.link) }} 名下。如果只是本地还没推送的分支，可以忽略。</p>
          <Button v-if="canDerive" variant="outline" size="sm" @click="useUpstream">
            改为把 {{ nameOf(editing.link) }} 设为上游项目
          </Button>
        </div>
        <small v-else-if="linkCheck?.failed" class="muted" role="status">暂时无法检查这个仓库是否有独立的提交。</small>
      </div>
      <div class="association">
        <label>上游项目<SelectField
          v-model="editing.upstream"
          aria-label="上游项目"
          :options="upstreamOptions"
          :disabled="!!editing.link"
        /></label>
        <small class="muted">{{ editing.link ? '副本沿用主项目的上游设置。' : '基于上游迁出做二次开发、并定期同步上游提交时设置。两边都有的提交只计入上游，本项目只统计自己的提交。' }}</small>
      </div>
      <Disclosure>
        <template #title>
          分支范围 ·
          {{ editing.selected.length ? `已选 ${editing.selected.length} 个` : '全部分支' }}
        </template>
        <Button variant="link" @click="editing.selected = []">
          清空选择，恢复全部
        </Button>
        <div class="branches">
          <label v-for="r in new Set([...editing.refs, ...editing.selected])" :key="r" class="check"><Checkbox
            :model-value="editing.selected.includes(r)"
            @update:model-value="
              v => {
                if (editing)
                  editing.selected
                    = v === true ? [...editing.selected, r] : editing.selected.filter(x => x !== r);
              }
            "
          />{{ r.replace('refs/heads/', '本地 / ').replace('refs/remotes/', '远程 / ')
          }}{{ editing.refs.includes(r) ? '' : ' · 已失效' }}</label>
        </div>
      </Disclosure>
      <label v-if="!editing.link">附加文件过滤规则<Textarea
        v-model="editing.ignore"
        placeholder="每行一条 glob，例如 generated/**"
      />
      </label>
      <fieldset>
        <legend>AI 授权</legend>
        <div class="toolbar">
          <label class="check"><Checkbox
            v-model="editing.ai"
            @update:model-value="
              v => {
                if (!v && editing) editing.deep = false;
              }
            "
          />允许 AI 分析</label>
          <label v-if="editing.ai" class="check"><Checkbox v-model="editing.deep" />授权发送代码差异</label>
        </div>
        <small v-if="editing.ai" class="hint">所选 AI 服务可能接收提交信息和项目描述。本机 Agent 也可能使用远程模型。</small>
      </fieldset>
    </div>
    <template v-if="editing" #footer>
      <Button variant="link" :disabled="saving || !old(editing)?.enabled" @click="sync(editing.id, true)">
        按已保存的设置重建索引
      </Button><span class="grow" /><Button variant="outline" :disabled="saving" @click="editing = undefined">
        取消
      </Button><Button
        variant="solid"
        :disabled="!editing.name.trim() || saving || verifying"
        @click="update"
      >
        保存设置
      </Button>
    </template>
  </ProjectDialog>
</template>

<style scoped src="../project-common.css"></style>

<style scoped>
.settings-body {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
}
.grid2 {
  gap: 14px 18px;
}
.grid2 > * {
  min-width: 0;
}
fieldset {
  min-width: 0;
  display: grid;
  gap: 6px;
  border-top: var(--hairline) solid var(--color-border);
}
legend {
  padding-right: 12px;
  font-size: 13px;
  font-weight: 600;
}
.toolbar {
  column-gap: 22px;
}
.association {
  display: grid;
  gap: 6px;
}
.association :deep([data-slot='select-trigger']) {
  width: 100%;
}
.diverged p {
  margin: 0 0 6px;
}
.settings-body :deep(textarea) {
  min-height: 66px;
  line-height: 1.6;
}
.hint {
  color: var(--color-text-warning);
}
.branches {
  overflow: auto;
  max-height: 160px;
}
</style>
