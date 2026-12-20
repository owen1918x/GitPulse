<script setup lang="ts">
import { ChevronDown, ChevronRight, FolderGit2 } from 'lucide-vue-next';
import { Button, Checkbox, Input, Textarea } from '@/components/ui';
import { useScan } from '../composables/useScan';
import ProjectDialog from './ProjectDialog.vue';

const emit = defineEmits<{ removed: [] }>();
const {
  state,
  pick,
  term,
  busy,
  scanError,
  visible,
  visibleSelected,
  chooseVisible,
  found,
  roots,
  chosen,
  directories,
  preview,
  tree,
  toggleFolder,
  collapsed,
  count,
  choose,
  when,
  old,
  isExcluded,
  duplicate,
  apply,
  closeScan,
  scanning,
  openScan,
} = useScan();
defineExpose({ openScan });
</script>

<template>
  <ProjectDialog
    :open="scanning"
    :wide="!!found?.length"
    title="扫描本地仓库"
    description="预览阶段仅读取本地仓库，不连接远程。"
    @close="closeScan"
  >
    <label>扫描目录 · 每行一个绝对路径<Textarea
      v-model="roots"
      :disabled="busy"
      :rows="found?.length ? Math.min(directories.length, 3) : 3" :class="{ resolved: found?.length }"
      placeholder="D:\projects"
      @input="found = null; scanError = ''"
    />
    </label>
    <p v-if="scanError" class="danger feedback" role="alert">
      {{ scanError }}
    </p>
    <p v-else-if="found && !found.length" class="feedback" role="status">
      没有发现 Git 仓库。请检查目录路径和读取权限，再开始扫描。
    </p>
    <template v-else-if="found">
      <div class="filters">
        <Input v-model="term" type="search" aria-label="搜索项目名称或路径" placeholder="搜索项目" :disabled="busy" />
        <Button v-if="term" variant="link" :disabled="busy" @click="term = ''">
          清空搜索
        </Button>
        <span class="muted" role="status">
          可见 {{ visible.length }} 个<span v-if="chosen.size > visibleSelected">，另有 {{ chosen.size - visibleSelected }} 个已选项目未显示</span>
        </span>
        <div class="bulk">
          <Button variant="outline" :disabled="busy || visibleSelected === visible.length" @click="chooseVisible(true)">
            全选可见
          </Button>
          <Button variant="outline" :disabled="busy || !visibleSelected" @click="chooseVisible(false)">
            取消可见
          </Button>
        </div>
      </div>
      <div class="tree">
        <div v-if="!tree.length" class="feedback" role="status">
          没有匹配的项目，请换个名称或路径搜索。
        </div>
        <div
          v-for="n in tree"
          :key="(n.project ? 'p' : 'd') + n.path"
          class="node" :class="{ folder: !n.project }"
          :style="{ paddingLeft: `${8 + 14 * Math.min(n.depth, 5)}px` }"
        >
          <Button
            v-if="!n.project"
            variant="ghost" uniform
            :aria-label="n.name"
            :aria-expanded="!collapsed.has(n.path)"
            @click="toggleFolder(n.path)"
          >
            <ChevronRight v-if="collapsed.has(n.path)" :size="14" /><ChevronDown
              v-else
              :size="14"
            />
          </Button>
          <FolderGit2 v-else :size="16" />
          <Checkbox
            :disabled="busy || n.children.every(p => p.removed)"
            :aria-label="n.name"
            :model-value="
              count(n) === n.children.length ? true : count(n) > 0 ? 'indeterminate' : false
            "
            @update:model-value="v => choose(n, v === true)"
          />
          <div class="grow title">
            <b>{{ n.name }}</b>
            <template v-if="n.project">
              <small class="muted">{{ n.project.branch }} · {{ when(n.project.latest) }}</small>
              <div class="path" :title="n.path">
                {{ n.path }}
              </div>
            </template>
            <span v-else class="muted"> · 已选 {{ count(n) }}/{{ n.children.length }}</span>
          </div>
          <Button v-if="n.project?.removed" variant="link" :disabled="busy" @click="closeScan();emit('removed')">
            已移除 · 查看恢复
          </Button><div v-else-if="n.project" class="options">
            <label v-if="!old(n.project)" class="check"><Checkbox v-model="n.project.sync" :disabled="busy" />同步远程</label>
            <span
              v-if="duplicate(n.project, found)"
              class="hint"
              :title="duplicate(n.project, found)?.path"
            >疑似副本</span>
            <span class="muted">{{
              old(n.project) ? '已添加' : isExcluded(n.path) ? '已排除' : '新项目'
            }}</span>
          </div>
        </div>
      </div>
      <small class="muted">仅对勾选同步远程的新项目获取远程分支。可在项目设置中关联副本。</small>
    </template>
    <template #footer>
      <Button v-if="state.desktop" variant="outline" :disabled="busy" @click="pick">
        添加目录
      </Button>
      <span v-if="found" class="summary grow" role="status">
        发现 {{ found.length }} 个 · <b>已选 {{ chosen.size }} 个</b> · 排除 {{ found.length - chosen.size }} 个
      </span>
      <span v-else class="grow" />
      <Button
        :variant="found ? 'outline' : 'solid'"
        :disabled="busy || !directories.length"
        @click="preview"
      >
        {{ busy && !found ? '扫描中…' : '开始扫描' }}
      </Button>
      <template v-if="found">
        <Button variant="solid" :disabled="busy" @click="apply">
          {{ busy ? '保存中…' : '确认选择' }}
        </Button>
      </template>
    </template>
  </ProjectDialog>
</template>

<style scoped src="../project-common.css"></style>

<style scoped>
textarea.resolved {
  min-height: 36px;
}
.feedback {
  margin: 0;
  padding: 14px;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.summary,
.filters,
.options {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--sub);
}
.summary b {
  color: var(--ink);
}
.filters,
.options,
.bulk {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.filters button {
  font-size: 12px;
  padding-inline: 9px;
}
.filters input {
  flex: 1 1 160px;
}
.tree {
  min-width: 0;
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-md);
}
.node {
  padding: 8px 12px;
  gap: 9px;
  border-color: var(--color-border-subtle);
}
.node.folder {
  background: var(--side);
  padding-block: 2px;
}
.node:first-child {
  border-top: none;
  border-radius: calc(var(--radius-md) - var(--hairline)) calc(var(--radius-md) - var(--hairline)) 0
    0;
}
.node:hover {
  background: var(--soft);
}
.node > svg {
  flex-shrink: 0;
  color: var(--sub);
}
.node small {
  margin-left: 10px;
  font-size: 12px;
}
.node .path {
  white-space: normal;
  overflow-wrap: anywhere;
  margin-top: 2px;
  color: var(--sub);
}
.options {
  flex-shrink: 0;
  gap: 12px;
}
.options .hint {
  color: var(--ink);
}
:root[data-density='compact'] .node:not(.folder) {
  padding-block: 5px;
}
@media (max-width: 720px) {
  .node:not(.folder) {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    row-gap: 2px;
  }
  .options {
    grid-column: 3;
  }
  .node small {
    display: block;
    margin-left: 0;
  }
  .summary.grow {
    order: -1;
    flex-basis: 100%;
  }
}
</style>
