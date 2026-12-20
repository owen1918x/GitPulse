<script setup lang="ts">
import type { Project } from '@gitpulse/shared';
import { FolderInput, RefreshCw } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox } from '@/components/ui';
import SuggestionInput from '@/components/ui/SuggestionInput.vue';
import { useProjects } from '../composables/useProjects';
import ProjectDialog from './ProjectDialog.vue';

const props = defineProps<{ visible: Project[], refreshing: boolean }>();
const emit = defineEmits<{ done: [] }>();
const checked = defineModel<string[]>({ required: true });
const { notify, post, refresh } = useApp();
const { sync, groups } = useProjects();
const selected = computed(() => {
  const ids = new Set(checked.value);
  return props.visible.filter(p => ids.has(p.id));
});
const enabled = computed(() => selected.value.filter(p => p.enabled));
const groupTargets = computed(() => selected.value.filter(p => !p.link));
const saving = ref(false);
const busy = computed(() => saving.value || props.refreshing);
const editing = ref(false);
const group = ref('');
const clear = ref(false);
function editGroup() {
  group.value = '';
  clear.value = false;
  editing.value = true;
}
async function apply() {
  const value = clear.value ? '' : group.value.trim();
  if (busy.value || !groupTargets.value.length || (!clear.value && !value))
    return;
  const changes = groupTargets.value.filter(p => p.group !== value).map(p => ({ ...p, group: value }));
  saving.value = true;
  try {
    if (changes.length) {
      await post('/projects', changes);
      await refresh();
    }
    editing.value = false;
    notify(changes.length ? `已更新 ${changes.length} 个项目的分组` : '所选项目的分组没有变化');
    emit('done');
  }
  finally {
    saving.value = false;
  }
}
async function syncSelected() {
  if (busy.value || !enabled.value.length)
    return;
  saving.value = true;
  try {
    await sync(enabled.value.map(p => p.id));
    emit('done');
  }
  finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="toolbar batch-bar">
    <label>
      <Checkbox
        aria-label="全选当前结果"
        :disabled="busy || !visible.length"
        :model-value="!selected.length ? false : selected.length === visible.length || 'indeterminate'"
        @update:model-value="v => checked = v === true ? visible.map(p => p.id) : []"
      />
      全选
    </label>
    <small class="grow" role="status">已选 {{ selected.length }} / {{ visible.length }}<template v-if="selected.length !== enabled.length"> · {{ selected.length - enabled.length }} 个停用项目不同步</template></small>
    <small v-if="selected.length && !groupTargets.length" class="muted">分组请勾选主项目</small>
    <Button variant="outline" :disabled="!groupTargets.length || busy" @click="editGroup">
      <FolderInput />设置分组
    </Button>
    <Button :disabled="!enabled.length || busy" @click="syncSelected">
      <RefreshCw />同步所选{{ enabled.length ? `（${enabled.length}）` : '' }}
    </Button>
    <Button variant="link" :disabled="saving" @click="emit('done')">
      退出批量
    </Button>
  </div>
  <ProjectDialog
    :open="editing"
    title="设置项目分组"
    :description="`将修改以下 ${groupTargets.length} 个项目的分组，其他设置保持不变。`"
    @close="editing = false"
  >
    <small v-if="groupTargets.length < selected.length" class="muted">已跳过 {{ selected.length - groupTargets.length }} 个关联副本，统计分组跟随主项目。</small>
    <div class="targets">
      <div v-for="p in groupTargets" :key="p.id" :title="p.path">
        <span class="target"><span class="ellipsis">{{ p.name }}</span><small class="ellipsis muted" dir="rtl"><bdi dir="ltr">{{ p.path }}</bdi></small></span>
        <small class="ellipsis">{{ p.group || '未分组' }}</small>
      </div>
    </div>
    <label class="field">目标分组<SuggestionInput v-model="group" :options="groups" :disabled="clear || busy" placeholder="输入新分组或选择已有分组" /></label>
    <label><Checkbox v-model="clear" :disabled="busy" />移出当前分组</label>
    <template #footer>
      <Button variant="outline" :disabled="saving" @click="editing = false">
        取消
      </Button>
      <Button :disabled="busy || !groupTargets.length || (!clear && !group.trim())" @click="apply">
        {{ clear ? '确认移出' : '保存分组' }}
      </Button>
    </template>
  </ProjectDialog>
</template>

<style scoped>
.batch-bar {
  padding: 10px 12px;
  background: var(--side);
  border-block: var(--hairline) solid var(--color-border);
  gap: 8px;
}
.batch-bar small {
  min-width: 68px;
}
.targets {
  max-height: 24vh;
  overflow: auto;
}
.target {
  display: grid;
  min-width: 0;
  gap: 2px;
  text-align: left;
}
.targets > div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  font-size: 13px;
  padding-block: 6px;
  border-bottom: var(--hairline) solid var(--color-border);
}
.field {
  display: grid;
  gap: 6px;
}
</style>
