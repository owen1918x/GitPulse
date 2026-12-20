<script setup lang="ts">
import type { Person } from '../composables/usePeople';
import { isSelf, personId } from '@gitpulse/shared';
import { Bot, Pencil, RotateCcw, UserCheck, Users, X } from 'lucide-vue-next';
import { computed, nextTick, ref } from 'vue';
import { useApp } from '@/client';
import { Button } from '@/components/ui';

const props = defineProps<{ person?: Person, people: Person[], selected: Person[] }>();
const emit = defineEmits<{
  merge: [list: Person[]]
  edit: [person: Person]
  clear: [email: string]
  focus: [email: string]
  setMe: [person: Person]
  reset: [person: Person]
}>();
const { state } = useApp();
const details = ref<HTMLElement>();
const mine = computed(() => !!props.person && isSelf(state.config, props.person));
const identities = computed(() => props.selected.length
  ? props.selected
  : props.people.filter(p => props.person && personId(state.config, p.email) === personId(state.config, props.person.email) && p.email !== props.person.email));

const possible = computed(() => props.people.filter(p => props.person && !p.bot && !props.person.bot && personId(state.config, p.email) !== personId(state.config, props.person.email) && !!p.author && p.author.trim().toLowerCase() === props.person.author.trim().toLowerCase()));
async function clear(email: string, index: number) {
  emit('clear', email);
  await nextTick();
  const buttons = details.value?.querySelectorAll<HTMLButtonElement>('.remove');
  (buttons?.[index] ?? buttons?.[index - 1] ?? details.value)?.focus({ preventScroll: true });
}
</script>

<template>
  <section ref="details" class="details" aria-label="身份详情" tabindex="-1">
    <template v-if="person">
      <header>
        <span class="avatar" aria-hidden="true">
          <Bot v-if="person.bot" :size="20" />
          <template v-else>{{ Array.from(person.name).slice(0, 2).join('').toUpperCase() }}</template>
        </span>
        <div>
          <h2>{{ person.name }}</h2>
          <small>{{ person.bot ? '自动化身份' : '开发者' }}<span v-if="mine" class="mine">本人</span></small>
        </div>
      </header>
      <div class="actions">
        <Button variant="outline" @click="emit('edit', person)">
          <Pencil />编辑身份
        </Button>
        <Button v-if="!mine && !person.bot && !state.config.ignored.includes(personId(state.config, person.email))" variant="outline" @click="emit('setMe', person)">
          <UserCheck />设为本人
        </Button>
      </div>
      <slot :person="person" /><dl>
        <dt>原始作者</dt>
        <dd>{{ person.author || '—' }}</dd>
        <dt>提交邮箱</dt>
        <dd>{{ person.email }}</dd>
        <dt>所属团队</dt>
        <dd>{{ person.team || '未分组' }}</dd>
      </dl>
      <Button v-if="Object.hasOwn(state.config.aliases, person.email)" variant="link" class="restore" @click="emit('reset', person)">
        <RotateCcw />还原身份
      </Button>
    </template>
    <template v-if="identities.length">
      <h3>{{ selected.length ? '已勾选身份' : '关联身份' }} <small>{{ identities.length }}</small></h3>
      <div v-for="(p, i) in identities" :key="p.email" class="identity">
        <button
          class="entry"
          :aria-current="p.email === person?.email"
          :title="`${p.author} · ${p.email}`"
          @click="emit('focus', p.email)"
        >
          <span class="ellipsis">{{ p.author }}</span>
          <small class="ellipsis">{{ p.email }}</small>
        </button>
        <Button
          v-if="selected.length"
          variant="ghost" uniform
          class="remove"
          :aria-label="`取消选择 ${p.email}`"
          @click="clear(p.email, i)"
        >
          <X />
        </Button>
      </div>
    </template>
    <template v-if="person && !selected.length && possible.length">
      <h3>可能是同一人</h3>
      <div v-for="p in possible" :key="p.email" class="identity">
        <span class="grow ellipsis" :title="p.email">{{ p.email }}</span><Button variant="link" @click="emit('merge', [person, p])">
          核对合并
        </Button>
      </div>
    </template>
    <div v-if="!identities.length && !person" class="empty">
      <Users />选择身份后查看详情
    </div>
  </section>
</template>

<style scoped>
.details {
  font-size: 13px;
  overflow-wrap: anywhere;
}
header,
.actions,
.identity {
  display: flex;
  align-items: center;
  gap: 10px;
}
.avatar {
  width: 40px;
  height: 40px;
  font-size: 15px;
}
h2 {
  font-size: 17px;
  margin: 0 0 3px;
}
small,
dt,
.restore {
  color: var(--sub);
  font-weight: 400;
  font-size: 12px;
}
.mine {
  margin-left: 8px;
}
.entry[aria-current='true'] {
  color: var(--blue);
}
.actions {
  margin: 18px 0;
  gap: 8px;
  flex-wrap: wrap;
}
.actions button {
  flex: 1;
  padding-inline: 7px;
}
dl,
h3 {
  border-top: var(--hairline) solid var(--color-border);
  padding-top: 18px;
}
dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  gap: 12px 16px;
  line-height: 1.55;
}
dd {
  margin: 0;
  text-align: right;
  user-select: text;
}
.restore {
  margin-top: 12px;
  margin-left: -5px;
}
h3 {
  margin: 20px 0 8px;
  font-size: 13px;
}
h3 small {
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
}
.identity {
  gap: 4px;
}
.entry {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 3px;
  min-width: 0;
  flex: 1;
  text-align: left;
  border: none;
  padding: 7px 8px;
  margin-left: -8px;
  background: transparent;
}
.entry[aria-current='true'] {
  background: var(--accent);
}
.entry:hover {
  background: var(--soft);
}
</style>
