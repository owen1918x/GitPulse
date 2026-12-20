<script setup lang="ts">
import type { WorkFact, WorkItem } from '@gitpulse/shared';
import { findRecall, recallItems } from '@gitpulse/shared';
import { Plus } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { Button } from '@/components/ui';

const props = defineProps<{
  items: WorkItem[]
  last: WorkFact
  today: string
  pinned: boolean
  busy: boolean
  origin: (fact: WorkFact) => string
}>();
const emit = defineEmits<{ note: [item: WorkItem], pin: [item: WorkItem] }>();
const pageSize = 6;
const limit = ref(pageSize);
const expanded = ref(false);
const query = ref('');
const list = ref<HTMLElement>();
const field = ref<HTMLInputElement>();
const entries = computed(() => recallItems(props.items, props.last.date, props.today));
const primary = computed(() => props.pinned ? undefined : entries.value[0]);
const fallback = computed(() => !props.pinned && !primary.value
  && !props.items.some(i => i.facts.some(f => f.key === props.last.key) && i.facts.some(f => f.date === props.today)));
const rest = computed(() => entries.value.length - Number(!!primary.value));
const toggleLabel = computed(() => {
  if (expanded.value)
    return '收起上次工作';
  if (props.pinned)
    return `回顾 ${props.last.date} 的其他工作 · ${rest.value} 项`;
  return rest.value ? `再看 ${rest.value} 项同日进展` : '查找同日来源';
});
const matches = computed(() => findRecall(entries.value, query.value, props.origin));
const visible = computed(() => {
  if (!expanded.value)
    return primary.value ? [primary.value] : [];
  return matches.value.slice(0, limit.value);
});
watch(entries, (next, before) => {
  // A successful continuation moves the item to the board. Don't leave an empty search behind.
  if (expanded.value && next.length < before.length) {
    expanded.value = false;
    query.value = '';
  }
});
watch(query, () => {
  limit.value = pageSize;
});
async function toggle() {
  expanded.value = !expanded.value;
  query.value = '';
  limit.value = pageSize;
  await nextTick();
  if (expanded.value)
    field.value?.focus();
}
async function more() {
  const index = limit.value;
  limit.value += pageSize;
  await nextTick();
  list.value?.querySelectorAll<HTMLElement>('.fact')[index]?.focus();
}
</script>

<template>
  <section v-if="entries.length || fallback" class="recall" :class="{ resume: !pinned }">
    <strong v-if="!pinned || expanded">上次工作 · {{ last.date }}</strong>
    <template v-if="fallback">
      <p>{{ last.text }}</p>
      <small>{{ last.time }} · {{ origin(last) }}</small>
    </template>
    <Button v-if="rest || expanded || (primary && primary.facts.length > 1)" variant="link" :aria-expanded="expanded" class="toggle" @click="toggle">
      {{ toggleLabel }}
    </Button>
    <div v-if="expanded" class="lookup">
      <input
        ref="field" v-model="query" type="search" aria-label="搜索上次工作"
        placeholder="搜索上次的事项、项目、原文或提交编号"
        @keydown.esc.stop="!$event.isComposing && (query = '')"
      >
      <small aria-live="polite">{{ matches.length }} / {{ entries.length }} 项</small>
    </div>
    <div ref="list">
      <div v-for="{ item, facts } in visible" :key="item.id" tabindex="-1" class="fact">
        <div class="description">
          <strong v-if="item.title !== facts[0].text && (item.named || !facts[0].text.includes(item.title))">{{ item.title }}</strong>
          <p>{{ facts[0].text }}</p>
          <small>{{ facts[0].time }} · {{ origin(facts[0]) }}</small>
          <details v-if="facts.length > 1" :key="query">
            <summary>另有 {{ facts.length - 1 }} 条同日来源</summary>
            <div v-for="fact in facts.slice(1)" :key="fact.key">
              <p>{{ fact.text }}</p>
              <small>{{ fact.time }} · {{ origin(fact) }}</small>
            </div>
          </details>
        </div>
        <div class="toolbar">
          <Button variant="outline" :disabled="busy" @click="emit('note', item)">
            <Plus />补进展
          </Button>
          <Button variant="outline" :disabled="busy" @click="emit('pin', item)">
            下次继续
          </Button>
        </div>
      </div>
      <p v-if="expanded && !matches.length" class="muted">
        没有匹配的上次工作。
      </p>
      <Button v-if="expanded && matches.length > limit" variant="link" @click="more">
        加载更多上次工作（剩余 {{ matches.length - limit }} 项）
      </Button>
    </div>
  </section>
</template>

<style scoped>
.recall {
  margin-block: 10px;
  overflow-wrap: anywhere;
}
.resume {
  background: var(--color-surface-tertiary);
  border: var(--hairline) solid var(--color-border);
  border-radius: 16px;
  padding: 12px 16px;
}
.fact,
.lookup {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
.description,
input {
  flex: 1 1 260px;
  min-width: 0;
}
.fact + .fact {
  border-top: var(--hairline) solid var(--color-border);
  padding-top: 10px;
}
p {
  white-space: pre-wrap;
  max-height: 8em;
  overflow: auto;
  margin: 4px 0;
  line-height: 1.6;
}
.toggle {
  margin-left: 8px;
}
.toggle,
summary {
  margin-top: 6px;
  padding-inline: 0;
  cursor: var(--cursor-interaction);
  font-size: var(--text-xs);
}
</style>
