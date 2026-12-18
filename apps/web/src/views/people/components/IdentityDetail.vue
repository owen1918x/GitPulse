<script setup lang="ts">
import type { Person } from '../composables/usePeople';
import { Bot, Pencil, Users, X } from 'lucide-vue-next';
import { computed } from 'vue';
import { useApp } from '@/client';
import { Button } from '@/components/ui';

const props = defineProps<{ person?: Person, people: Person[], selected: Person[] }>();
defineEmits<{ edit: [person: Person], clear: [email: string], focus: [email: string] }>();
const { state } = useApp();
const related = computed(() => props.people.filter(p => p.name === props.person?.name));
</script>

<template>
  <section class="details">
    <template v-if="person">
      <div class="toolbar">
        <span class="avatar"><Bot v-if="person.bot" /><template v-else>{{
          person.name.slice(0, 2).toUpperCase()
        }}</template></span>
        <div class="grow" />
        <Button variant="outline" @click="$emit('edit', person)">
          <Pencil />编辑身份
        </Button>
      </div>
      <h2>{{ person.name }}</h2>
      <small>{{ person.email }}</small>
      <dl>
        <dt>原始作者</dt>
        <dd>{{ person.author }}</dd>
        <dt>身份类型</dt>
        <dd>
          {{ person.bot ? '自动化' : '开发者'
          }}{{ person.name === state.config.me ? ' · 本人' : '' }}
        </dd>
        <dt>所属团队</dt>
        <dd>{{ person.team || '未分组' }}</dd>
      </dl>
      <hr>
    </template>
    <div class="toolbar">
      <h3>{{ selected.length ? '已勾选身份' : '同名身份' }}</h3>
      <span class="pill">{{ selected.length || related.length }}</span>
    </div>
    <div v-for="p in selected.length ? selected : related" :key="p.email" class="toolbar identity">
      <button
        class="grow"
        :class="{ current: p.email === person?.email }"
        @click="$emit('focus', p.email)"
      >
        {{ p.author }}<small>{{ p.email }}</small>
      </button>
      <Button
        v-if="selected.length"
        variant="ghost"
        :aria-label="`取消选择 ${p.email}`"
        @click="$emit('clear', p.email)"
      >
        <X />
      </Button>
    </div>
    <div v-if="!selected.length && !related.length" class="empty">
      <Users />选择身份后查看详情
    </div>
    <hr>
    <h3>身份合并</h3>
    <p>勾选同一开发者的多个邮箱，合并后按统一名称统计。还原单个邮箱可解除关联。</p>
  </section>
</template>

<style scoped>
.details {
  overflow-wrap: anywhere;
  font-size: 13px;
}
.avatar {
  width: 44px;
  height: 44px;
  font-size: 16px;
}
h2 {
  font-size: 20px;
  margin: 14px 0 2px;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 16px;
  margin-top: 24px;
}
dd {
  text-align: right;
  font-weight: 500;
}
dt,
p {
  color: var(--sub);
}
p {
  line-height: 1.8;
  margin-top: 10px;
}
hr {
  margin: 24px 0;
  border-color: var(--line);
}
.identity {
  margin-top: 10px;
}
.identity .grow {
  background: transparent;
  display: block;
  text-align: left;
  border: none;
  padding: 6px 8px;
}
.identity .grow.current {
  background: var(--accent);
  color: var(--blue);
}
.identity .grow:hover {
  background: var(--soft);
}
small {
  display: block;
  margin-top: 2px;
}
</style>
