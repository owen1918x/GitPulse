<script setup lang="ts">
import { ChevronDown, ChevronRight, FolderGit2 } from 'lucide-vue-next';
import { Button, Checkbox, Input, Textarea } from '@/components/ui';
import { useScan } from '../composables/useScan';
import ProjectDialog from './ProjectDialog.vue';

const {
  state,
  pick,
  term,
  busy,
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
    wide
    title="扫描本地仓库"
    description="预览阶段仅读取本地仓库，不连接远程。"
    @close="closeScan"
  >
    <label>扫描目录 · 每行一个绝对路径<Textarea
      v-model="roots"
      :disabled="busy"
      rows="3"
      placeholder="D:\projects"
      @input="found = null"
    />
    </label>
    <div class="toolbar">
      <Button v-if="state.desktop" variant="outline" :disabled="busy" @click="pick">
        添加目录
      </Button>
      <span class="grow" />
      <Button
        :variant="found ? 'outline' : 'default'"
        :disabled="busy || !directories.length"
        @click="preview"
      >
        {{ busy ? '处理中…' : '开始扫描' }}
      </Button>
    </div>
    <template v-if="found">
      <div class="toolbar">
        <b class="grow">发现 {{ found.length }} 个 · 已选 {{ chosen.size }} 个 · 排除
          {{ found.length - chosen.size }} 个</b><Input v-model="term" placeholder="搜索项目" />
      </div>
      <div class="tree">
        <div v-if="!tree.length" class="empty">
          没有找到匹配的 Git 项目
        </div>
        <div
          v-for="n in tree"
          :key="(n.project ? 'p' : 'd') + n.path"
          class="node"
          :style="{ paddingLeft: `${8 + 16 * n.depth}px` }"
        >
          <Button
            v-if="!n.project"
            variant="ghost"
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
            :disabled="busy"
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
            <span v-else class="muted"> · {{ n.children.length }}</span>
          </div>
          <template v-if="n.project">
            <label v-if="!old(n.project)" class="check"><Checkbox v-model="n.project.sync" :disabled="busy" />同步远程</label>
            <span
              v-if="duplicate(n.project, found)"
              class="hint"
              :title="duplicate(n.project, found)?.path"
            >疑似副本</span>
            <span class="pill">{{
              old(n.project) ? '已添加' : isExcluded(n.path) ? '已排除' : '新项目'
            }}</span>
          </template>
        </div>
      </div>
      <div class="toolbar">
        <small class="muted grow">仅对勾选同步远程的新项目获取远程分支。可在项目设置中关联副本。</small><Button variant="default" :disabled="busy" @click="apply">
          确认选择
        </Button>
      </div>
    </template>
  </ProjectDialog>
</template>

<style scoped src="../project-common.css"></style>

<style scoped>
.tree {
  max-height: 42vh;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.node {
  padding: 10px;
  gap: 9px;
}
.node:first-child {
  border-top: none;
}
.node:hover {
  background: var(--hover);
}
.node small {
  margin-left: 10px;
}
</style>
