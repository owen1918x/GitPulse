<script setup lang="ts">
import type { Config } from '@gitpulse/shared';
import type { Person } from '../composables/usePeople';
import { personId } from '@gitpulse/shared';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogTitle, Input, SelectField } from '@/components/ui';
import { confirm as confirmAction } from '@/services/dialog';

const props = defineProps<{ people: Person[], saving: boolean, persist: (change: () => void, message: string) => Promise<boolean> }>();
const { state } = useApp();
type Group = Config['collections'][number];
const shown = ref(false);
const id = ref('');
const name = ref('');
const members = ref<string[]>([]);
const search = ref('');
const preselected = ref<string[]>([]);
const groups = computed(() => state.config.collections ?? []);
const current = computed(() => groups.value.find(c => c.id === id.value));
const eligible = computed(() => {
  const directory = new Map<string, Person>();
  const ignored = new Set(state.config.ignored);
  for (const p of props.people) {
    const key = personId(state.config, p.email);
    if (!p.bot && !ignored.has(key))
      directory.set(key, p);
  }
  return directory;
});
const candidates = computed(() => [...eligible.value].filter(([,p]) => [p.name, p.author, p.team, p.email].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())));
const unavailable = computed(() => members.value.filter(key => !eligible.value.has(key)));
const duplicate = computed(() => groups.value.some(g => g.id !== id.value && g.name === name.value.trim()));
function choose(key: string) {
  id.value = key;
  name.value = current.value?.name ?? '';
  search.value = '';
  members.value = [...new Set([...(current.value?.members ?? []), ...preselected.value])];
}
function open(list: Person[] = []) {
  preselected.value = list.map(p => personId(state.config, p.email)).filter(key => eligible.value.has(key));
  choose(preselected.value.length ? '' : groups.value[0]?.id ?? '');
  shown.value = true;
}
async function commit(remove = false) {
  if (props.saving)
    return;
  if (remove) {
    if (!current.value || !await confirmAction('成员与原始提交将保留。引用该集合的筛选和任务需要重新选择人员。', '删除此集合？', '删除', true))
      return;
  }
  else if (!name.value.trim() || duplicate.value) {
    return;
  }
  const next: Group = { id: id.value || crypto.randomUUID(), name: name.value.trim(), members: [...members.value] };
  const saved = await props.persist(() => {
    state.config.collections = remove ? groups.value.filter(g => g.id !== id.value) : current.value ? groups.value.map(g => g.id === next.id ? next : g) : [...groups.value, next];
  }, remove ? '已删除人员集合' : '人员集合已保存');
  if (saved)
    shown.value = false;
}
defineExpose({ open });
</script>

<template>
  <Dialog :open="shown" @update:open="v => !saving && (shown = v)">
    <DialogContent class="form-dialog" :show-close="!saving" @pointer-down-outside.prevent>
      <template #header>
        <DialogTitle>人员集合</DialogTitle><DialogDescription>{{ preselected.length ? '已勾选的人员会加入所选集合，保存后生效。' : '同一人可以加入多个集合，团队归属不受影响。' }}</DialogDescription>
      </template>
      <SelectField aria-label="选择人员集合" :model-value="id" :disabled="saving" :options="[{ value: '', label: '新建集合' }, ...groups.map(g => ({ value: g.id, label: g.name }))]" @update:model-value="choose" />
      <Input v-model="name" maxlength="60" aria-label="集合名称" placeholder="集合名称" :disabled="saving" />
      <small v-if="duplicate" role="alert" class="danger">集合名称已存在</small>
      <Input v-model="search" type="search" aria-label="搜索集合成员" placeholder="搜索人员、邮箱或团队" />
      <div class="members">
        <label v-for="[key, p] in candidates" :key="key">
          <Checkbox :model-value="members.includes(key)" :disabled="saving" @update:model-value="v => members = v ? [...members, key] : members.filter(i => i !== key)" />
          <span class="ellipsis">{{ p.name }}</span><small class="ellipsis">{{ p.email }}</small></label>
        <p v-if="!candidates.length" class="muted">
          没有可选成员
        </p>
      </div>
      <small class="muted">已选 {{ members.length }} 人<template v-if="unavailable.length"> · {{ unavailable.length }} 人已忽略或暂不可用 <Button variant="link" :disabled="saving" @click="members = members.filter(key => eligible.has(key))">从集合移除</Button></template></small>
      <template #footer>
        <Button v-if="current" class="danger" variant="link" :disabled="saving" @click="commit(true)">
          删除集合
        </Button><span class="grow" /><Button variant="outline" :disabled="saving" @click="shown = false">
          取消
        </Button><Button :disabled="saving || duplicate || !name.trim()" @click="commit()">
          保存集合
        </Button>
      </template>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.members {
  overflow: auto;
  max-height: min(30vh, 270px);
  border-block: var(--hairline) solid var(--color-border);
  scrollbar-width: thin;
}
.members label {
  display: grid;
  grid-template-columns: auto 1fr 1.2fr;
  align-items: center;
  gap: 10px;
  padding: 9px 6px;
  font-size: 13px;
}
.members label:hover {
  background: var(--soft);
}
.members small {
  text-align: right;
  color: var(--sub);
}
</style>
