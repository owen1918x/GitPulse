<script setup lang="ts">
import type { CopyPair } from '@gitpulse/shared';
import { pairKey } from '@gitpulse/shared';
import { ref } from 'vue';
import { useApp } from '@/client';

defineProps<{ pairs: CopyPair[] }>();
const emit = defineEmits<{ done: [] }>();
const { state, save, notify } = useApp();
const name = (id: string) => state.projects.find(p => p.id === id)?.name || id;
const saving = ref(false);
async function keepSeparate(pair: CopyPair) {
  const key = pairKey(pair.main, pair.copy);
  if (saving.value || state.config.separate.includes(key))
    return;
  saving.value = true;
  const previous = state.config.separate;
  try {
    state.config.separate = [...previous, key];
    await save();
    notify(`${name(pair.main)} 与 ${name(pair.copy)} 将分别统计，不再提示`);
  }
  catch (error) {
    state.config.separate = previous;
    throw error;
  }
  finally {
    saving.value = false;
  }
}
</script>

<template>
  <ul class="relations">
    <li v-for="pair in pairs" :key="pairKey(pair.main, pair.copy)">
      <p class="pair">
        <strong>{{ name(pair.main) }}</strong> 与 <strong>{{ name(pair.copy) }}</strong><small>{{ pair.reason }}</small>
      </p>
      <div class="choices" role="group" :aria-label="`${name(pair.main)} 与 ${name(pair.copy)} 的关系`">
        <RouterLink v-if="pair.mergeable" :to="{ path: '/projects', query: { id: pair.copy, link: pair.main } }" @click="emit('done')">
          同一仓库的副本<small>合并为一个项目，相同提交只算一次</small>
        </RouterLink>
        <RouterLink v-for="[base, derived] in [[pair.main, pair.copy], [pair.copy, pair.main]]" :key="derived" :to="{ path: '/projects', query: { id: derived, upstream: base } }" @click="emit('done')">
          {{ name(derived) }} 基于 {{ name(base) }} 二次开发<small>同步自 {{ name(base) }} 的提交只算在 {{ name(base) }}，{{ name(derived) }} 只统计自己的提交</small>
        </RouterLink>
        <button type="button" :disabled="saving" @click="keepSeparate(pair)">
          各自独立<small>分别统计，不再提示</small>
        </button>
      </div>
    </li>
  </ul>
</template>

<style scoped>
/* The popovers hosting this list share one panel style. */
:global(.relation-sheet[data-slot='popover-content']) {
  width: min(400px, 92vw);
  max-height: min(480px, var(--reka-popover-content-available-height));
  overflow: auto;
  font-size: 13px;
  overflow-wrap: anywhere;
}
:global(.relation-sheet h3) {
  font-size: 14px;
}
:global(.relation-sheet > p) {
  color: var(--sub);
  line-height: 1.6;
  margin: 5px 0 0;
}
.relations {
  padding: 0;
  margin: 12px 0 0;
  list-style: none;
}
.relations li {
  padding-top: 12px;
  border-top: var(--hairline) solid var(--color-border);
}
.relations li + li {
  margin-top: 12px;
}
.pair {
  margin: 0;
  overflow-wrap: anywhere;
}
.pair small {
  margin-left: 8px;
  color: var(--sub);
  font-size: 12px;
}
.choices {
  display: grid;
  gap: 4px;
  margin-top: 8px;
}
.choices :is(a, button) {
  display: grid;
  gap: 1px;
  width: 100%;
  padding: 7px 9px;
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--paper);
  color: var(--ink);
  font: inherit;
  font-size: 13px;
  text-align: left;
  justify-items: start;
  overflow-wrap: anywhere;
}
.choices :is(a, button):hover {
  border-color: var(--blue);
  background: var(--soft);
}
.choices small {
  color: var(--sub);
  font-size: 12px;
  line-height: 1.5;
}
</style>
