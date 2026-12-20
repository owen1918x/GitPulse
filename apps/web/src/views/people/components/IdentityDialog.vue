<script setup lang="ts">
import type { Person } from '../composables/usePeople';
import { isSelf, mergeMembership, personId } from '@gitpulse/shared';
import { computed, ref } from 'vue';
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
import { shakeDialog } from '@/utils/shake';

const props = defineProps<{ teams: string[], people: Person[] }>();
const emit = defineEmits<{ mark: [person: string, id: string], saved: [] }>();
const { state, save, notify } = useApp();
const editing = ref<Person[]>([]);
const name = ref('');
const group = ref('');
const isBot = ref(false);
const mine = ref(false);
const assign = ref(false);
const removeTeam = ref(false);
const saving = ref(false);
const failed = ref(false);
const merging = computed(() => !assign.value && new Set(editing.value.map(p => personId(state.config, p.email))).size > 1);
const ignored = computed(() => editing.value.some(p => state.config.ignored.includes(personId(state.config, p.email))));
const valid = computed(() => assign.value ? removeTeam.value || !!group.value.trim() : !!name.value.trim() && !(ignored.value && mine.value));
let trigger: HTMLElement | undefined;
function open(list: Person[], asTeam = false) {
  if (!list.length || saving.value)
    return;
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  failed.value = false;
  removeTeam.value = false;
  assign.value = asTeam;
  const ids = new Set(list.map(p => personId(state.config, p.email)));
  editing.value = [...list, ...props.people.filter(p => ids.has(personId(state.config, p.email)) && !list.includes(p))];
  name.value = list[0].name;
  group.value = asTeam ? '' : list[0].team;
  isBot.value = list.every(p => p.bot);
  mine.value = editing.value.some(p => isSelf(state.config, p));
}
function restore(event: Event) {
  if (!trigger?.isConnected)
    trigger = document.querySelector<HTMLElement>('.people .person[aria-pressed="true"], .people .query input') ?? undefined;
  if (trigger) {
    event.preventDefault();
    trigger.focus({ preventScroll: true });
  }
}
function close() {
  if (!saving.value)
    editing.value = [];
}
async function apply() {
  if (!valid.value || saving.value || !editing.value.length)
    return;
  const items = editing.value;
  const config = state.config;
  const before = { ...config };
  const primary = items.find(p => isSelf(config, p)) ?? items[0];
  const id = personId(config, primary.email);
  const ids = new Set(items.map(p => personId(config, p.email)));
  const wasMe = items.some(p => isSelf(config, p));
  const team = removeTeam.value ? '' : group.value.trim();
  const display = name.value.trim();
  const changes = Object.fromEntries(items.map(p => [p.email, {
    id: assign.value ? personId(config, p.email) : id,
    name: assign.value ? p.name : display,
    team,
    bot: assign.value ? p.bot : isBot.value,
  }]));
  failed.value = false;
  saving.value = true;
  try {
    // Include known identities whose repositories are currently offline.
    for (const [email, alias] of Object.entries(config.aliases)) {
      if (ids.has(personId(config, email)) && !Object.hasOwn(changes, email)) {
        changes[email] = { id: assign.value ? personId(config, email) : id, name: assign.value ? alias.name : display, team, bot: assign.value ? alias.bot : isBot.value };
      }
    }
    if (merging.value)
      mergeMembership(config, items, id);
    config.aliases = { ...config.aliases, ...changes };
    if (!assign.value) {
      if (mine.value && !isBot.value)
        emit('mark', display, id);
      else if (wasMe)
        emit('mark', '', '');
    }
    await save();
    notify(assign.value ? '团队已更新' : merging.value ? '身份已合并' : '身份设置已保存');
    editing.value = [];
    emit('saved');
  }
  catch {
    Object.assign(state.config, before);
    failed.value = true;
    shakeDialog();
  }
  finally {
    saving.value = false;
  }
}
defineExpose({ open });
</script>

<template>
  <Dialog :open="!!editing.length" @update:open="value => !value && close()">
    <DialogContent class="form-dialog" :show-close="!saving" @close-auto-focus="restore" @pointer-down-outside.prevent>
      <template #header>
        <DialogTitle>
          {{ assign ? '设置团队' : merging ? '合并 Git 身份' : '编辑身份' }}
        </DialogTitle>
        <DialogDescription>
          <template v-if="assign">
            为 {{ editing.length }} 个身份设置团队。将保留当前名称和自动化标记，后续识别规则不会覆盖它们。
          </template>
          <template v-else-if="merging">
            这 {{ editing.length }} 个邮箱将归入同一人，集合合并，忽略状态优先。
          </template>
          <template v-else-if="editing.length > 1">
            更改将应用于此人的所有关联邮箱。
          </template><template v-else>
            {{ editing[0]?.author }} · {{ editing[0]?.email }}
          </template>
        </DialogDescription>
      </template>
      <ul v-if="assign || editing.length > 1" class="identities" aria-label="所选身份">
        <li v-for="item in editing" :key="item.email">
          <div>
            <strong>{{ item.name }}</strong>
            <small>{{ item.email }}</small>
          </div>
          <span>{{ item.team || '未分组' }}</span>
        </li>
      </ul>
      <label v-if="!assign" class="field">显示名称
        <Input v-model="name" :disabled="saving" placeholder="请输入显示名称" />
      </label>
      <label class="field">团队
        <SuggestionInput
          v-model="group"
          :disabled="saving || removeTeam"
          :options="teams"
          :placeholder="assign ? '选择现有团队或输入新团队名' : '未分组'"
        />
      </label>
      <label v-if="assign"><Checkbox v-model="removeTeam" :disabled="saving" />移出当前团队</label>
      <div v-else class="toolbar">
        <label><Checkbox v-model="mine" :disabled="saving || isBot || (ignored && !mine)" />设为本人</label>
        <label><Checkbox v-model="isBot" :disabled="saving || mine" />自动化身份</label>
      </div>
      <small v-if="!assign && ignored" class="muted">已忽略身份需要先恢复，才能设为本人。</small>
      <small v-if="failed" class="danger" role="alert">保存失败，已保留输入，请重试。</small>
      <template #footer>
        <Button variant="outline" :disabled="saving" @click="close">
          取消
        </Button>
        <Button :disabled="saving || !valid" @click="apply">
          {{ saving ? '保存中…' : assign ? removeTeam ? '确认移出' : '保存团队' : merging ? '确认合并' : '保存' }}
        </Button>
      </template>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.identities {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: min(180px, 25vh);
  overflow: auto;
  font-size: 13px;
  overflow-wrap: anywhere;
  scrollbar-width: thin;
}
.identities li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 9px 0;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
}
.identities li:first-child {
  padding-top: 0;
}
.identities strong {
  font-weight: 500;
}
.identities small,
.identities span {
  display: block;
  color: var(--sub);
  font-size: 12px;
}
.identities span {
  max-width: 34%;
  text-align: right;
}
.field {
  display: grid;
  gap: 6px;
}
</style>
