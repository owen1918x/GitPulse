<script setup lang="ts">
import type { WorkFact, WorkItem, WorkView } from '@gitpulse/shared';
import { mergedPlan, retainedWorkTitle, workMergeLimit, workPlanLimit, workSearchTerms } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { Button, Checkbox, Input, SelectField } from '@/components/ui';

const props = defineProps<{
  item: WorkItem
  items: WorkItem[]
  today: string
  origin: (fact: WorkFact) => string
  busy: boolean
  suggestions: WorkView['suggestions']
}>();
const selected = defineModel<string[]>({ required: true });
const title = defineModel<string>('title', { required: true });
const query = ref('');
const review = ref(false);
const preferredOnly = ref(false);
const selectedTitle = ref('');
const limit = ref(40);
const hints = computed(() => {
  const map = new Map<string, string>();
  for (const { id, other, reason } of props.suggestions) {
    if (id === props.item.id || other === props.item.id)
      map.set(id === props.item.id ? other : id, reason);
  }
  return map;
});
const candidates = computed(() => props.items
  .filter(i => i.id !== props.item.id)
  .sort((a, b) => Number(hints.value.has(b.id)) - Number(hints.value.has(a.id))));
const preferred = computed(() => candidates.value.filter(i => i.named || i.pinned));
const byId = computed(() => new Map(candidates.value.map(i => [i.id, i])));
const chosen = computed(() => selected.value.flatMap(id => byId.value.get(id) ?? []));
const combined = computed(() => [props.item, ...chosen.value]);
const retained = computed(() => retainedWorkTitle(combined.value));
const names = computed(() => [...new Set(combined.value.filter(i => i.named).map(i => i.title))]);
const includesHistory = computed(() => combined.value.some(i => i.facts.some(f => f.date !== props.today)));
watch(names, (values) => {
  if (!values.includes(selectedTitle.value))
    selectedTitle.value = '';
});
const plan = computed(() => mergedPlan(combined.value));
const total = computed(() => chosen.value.reduce((n, item) => n + item.facts.length, 0));
const results = computed(() => {
  if (review.value)
    return chosen.value;
  const pool = preferredOnly.value ? preferred.value : candidates.value;
  const terms = workSearchTerms(query.value);
  if (!terms.length)
    return pool;
  return pool.filter((item) => {
    const source = item.facts.map(f => [f.date, f.time, props.origin(f), f.hash, f.text].join(' '));
    const text = [item.title, item.plan, ...source].join('\n').toLowerCase();
    return terms.every(term => text.includes(term));
  });
});
const list = ref<HTMLElement>();
watch([query, review, preferredOnly], () => {
  limit.value = 40;
  list.value?.scrollTo(0, 0);
});
function toggle(id: string) {
  const next = selected.value.includes(id)
    ? selected.value.filter(key => key !== id)
    : [...selected.value, id];
  selected.value = next;
  if (!next.length)
    review.value = false;
}
defineExpose({
  selectedTitle,
  canSave: computed(() => chosen.value.length > 0 && chosen.value.length === selected.value.length && plan.value.length <= workPlanLimit),
});
</script>

<template>
  <div v-if="!review" class="toolbar lookup">
    <Input v-model="query" type="search" aria-label="搜索合并来源" placeholder="搜索项目、标题、原文或提交编号" />
    <Button
      v-if="preferred.length && preferred.length < candidates.length"
      size="sm"
      :variant="preferredOnly ? 'soft' : 'outline'"
      :aria-pressed="preferredOnly"
      @click="preferredOnly = !preferredOnly"
    >
      已命名或接续 · {{ preferred.length }}
    </Button>
  </div>
  <div class="toolbar">
    <small class="grow" role="status">已选 {{ selected.length }} 项 · 将并入 {{ total }} 条来源</small>
    <Button variant="link" :disabled="!selected.length" @click="review = !review">
      {{ review ? '返回搜索' : '核对已选' }}
    </Button>
  </div>
  <div ref="list" class="choices" aria-label="合并来源" role="group">
    <label v-for="entry in results.slice(0, limit)" :key="entry.id" :class="{ chosen: selected.includes(entry.id) }">
      <Checkbox
        :model-value="selected.includes(entry.id)"
        :disabled="busy || (selected.length >= workMergeLimit && !selected.includes(entry.id))"
        :aria-label="entry.title"
        @update:model-value="toggle(entry.id)"
      />
      <span>
        <strong>{{ entry.title }}</strong>
        <small v-if="entry.named || entry.pinned">{{ entry.named ? '已命名' : '' }}{{ entry.named && entry.pinned ? ' · ' : '' }}{{ entry.pinned ? '下次继续' : '' }}</small>
        <small v-if="hints.has(entry.id)">可能相关 · {{ hints.get(entry.id) }}</small>
        <small v-if="entry.plan">下一步 · {{ entry.plan }}</small>
        <span v-for="f in entry.facts" :key="f.key" class="fact">
          <small>{{ f.date }} {{ f.time }} · {{ origin(f) }}</small>
          <span v-if="f.text !== entry.title" :class="{ excerpt: !selected.includes(entry.id) }">{{ f.text }}</span>
        </span>
      </span>
    </label>
    <p v-if="!results.length">
      没有匹配的事项
    </p>
    <Button v-if="results.length > limit" variant="link" @click="limit += 40">
      显示更多（还有 {{ results.length - limit }} 项）
    </Button>
  </div>
  <small v-if="selected.length >= workMergeLimit">一次最多并入 {{ workMergeLimit }} 项</small>
  <small v-if="selected.length && plan" :class="{ danger: plan.length > workPlanLimit }">
    {{ plan.length > workPlanLimit ? `合并后下一步超过 ${workPlanLimit} 字，请取消部分勾选或先精简计划` : `合并后下一步 · ${plan}` }}
  </small>
  <small v-if="selected.length && includesHistory">包含历史来源。事项日报只写今天的进展，不带入跨日名称和计划。</small>
  <SelectField
    v-if="names.length > 1"
    aria-label="沿用已有名称"
    :model-value="selectedTitle || retained"
    :options="names"
    :disabled="busy || !!title.trim()"
    @update:model-value="selectedTitle = $event"
  />
  <Input v-model="title" aria-label="合并后名称" maxlength="120" :disabled="busy" :placeholder="names.length > 1 ? '另填名称可替换上方选择' : retained ? `沿用名称 · ${retained}` : '合并后名称（可选，留空自动命名）'" />
</template>

<style scoped>
.lookup input {
  flex: 1;
  min-width: 0;
}
.choices {
  max-height: 36dvh;
  overflow: auto;
  overscroll-behavior: contain;
}
.choices label {
  display: flex;
  width: 100%;
  align-items: flex-start;
  gap: 12px;
  padding: 10px;
  border-bottom: var(--hairline) solid var(--color-border);
  cursor: var(--cursor-interaction);
}
label:hover,
.chosen {
  background: var(--color-surface);
}
label > span {
  min-width: 0;
}
small,
.fact,
.fact span {
  display: block;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
small:not(.danger) {
  color: var(--sub);
}
.fact span.excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
