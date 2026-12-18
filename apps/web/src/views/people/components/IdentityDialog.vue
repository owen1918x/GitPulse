<script setup lang="ts">
import type { Person } from '../composables/usePeople';
import { Check } from 'lucide-vue-next';
import { ref } from 'vue';
import { useApp } from '@/client';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
} from '@/components/ui';
import SuggestionInput from '@/components/ui/SuggestionInput.vue';

defineProps<{ teams: string[] }>();
const emit = defineEmits<{ mark: [person: string], saved: [] }>();
const { state, save, notify } = useApp();
const editing = ref<Person[]>([]);
const name = ref('');
const group = ref('');
const isBot = ref(false);
const mine = ref(false);
const assign = ref(false);
function open(list: Person[], asTeam = false) {
  if (!list.length)
    return;
  assign.value = asTeam;
  editing.value = list;
  name.value = list[0].name;
  group.value = list[0].team;
  isBot.value = list.every(p => p.bot);
  mine.value = list.some(p => !!state.config.me && p.name === state.config.me);
}
async function apply() {
  if (!name.value.trim() && !assign.value)
    return;
  const items = editing.value;
  const c = state.config;
  const aliases = { ...c.aliases };
  for (const p of items) {
    Object.defineProperty(aliases, p.email, {
      value: {
        name: assign.value ? p.name : name.value.trim(),
        team: group.value.trim(),
        bot: assign.value ? p.bot : isBot.value,
      },
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  if (!assign.value) {
    if (mine.value)
      emit('mark', name.value.trim());
    else if (items.some(p => p.name === c.me))
      emit('mark', '');
  }
  c.aliases = aliases;
  await save();
  notify(assign.value ? '团队已更新' : '身份设置已保存');
  editing.value = [];
  emit('saved');
}
defineExpose({ open });
</script>

<template>
  <Dialog
    :open="!!editing.length"
    @update:open="
      value => {
        if (!value) editing = [];
      }
    "
  >
    <DialogContent class="stack">
      <DialogTitle>
        {{ assign ? '设置团队' : editing.length > 1 ? '合并 Git 身份' : '编辑身份' }}
      </DialogTitle>
      <DialogDescription>本次修改将应用于以下 {{ editing.length }} 个 Git 身份。</DialogDescription>
      <div class="emails">
        <div v-for="item in editing" :key="item.email">
          {{ item.author }} · {{ item.email }}
        </div>
      </div>
      <label v-if="!assign" class="field">显示名称<Input v-model="name" placeholder="请输入统一名称" /></label>
      <label class="field">团队<SuggestionInput
        v-model="group"
        :options="teams"
        placeholder="输入新团队名，留空取消分组"
      /></label>
      <div v-if="!assign" class="toolbar">
        <label><Checkbox v-model="mine" class="mr-2" />设为本人</label><label><Checkbox v-model="isBot" class="mr-2" />自动化身份</label>
      </div>
      <div class="toolbar">
        <span class="grow" /><Button variant="outline" @click="editing = []">
          取消
        </Button><Button @click="apply">
          <Check />保存
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.emails {
  background: var(--soft);
  padding: 10px 15px;
  border-radius: 10px;
}
.emails {
  max-height: 190px;
  overflow: auto;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.field {
  display: grid;
  gap: 6px;
}
</style>
