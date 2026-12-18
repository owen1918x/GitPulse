<script setup>
import { computed, ref, watch } from 'vue';
import { ChevronDown, GitCommitHorizontal } from 'lucide-vue-next';
import { repos } from './data';

const props = defineProps({ rows: { type: Array, required: true } });
defineEmits(['project']);
const closed = ref([false, false]);
const selected = ref('');
const groups = computed(() =>
  ['下午', '上午'].map((name, i) => ({
    name,
    entries: props.rows.filter(([time]) => time < '12:00' === Boolean(i)),
  })),
);
watch(
  () => props.rows,
  rows => {
    closed.value = [false, false];
    selected.value = rows[0]?.[3];
  },
  { immediate: true },
);

function navigate(event) {
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll('.entry-button')];
  const i = buttons.indexOf(event.target);
  if (i < 0) return;
  event.preventDefault();
  const next = [i + 1, i - 1, 0, buttons.length - 1][keys.indexOf(event.key)];
  const button = buttons[next];
  button?.focus();
  button?.click();
}
</script>

<template>
  <div class="activity" @keydown="navigate">
    <template v-for="({ name, entries }, i) in groups" :key="name">
      <template v-if="entries.length">
        <button class="period" :aria-expanded="!closed[i]" @click="closed[i] = !closed[i]">
          <ChevronDown />{{ name }}<span>{{ entries.length }}</span>
        </button>
        <template v-if="!closed[i]">
          <div
            v-for="[time, project, title, hash, plus, minus] in entries"
            :key="hash"
            class="entry"
            :class="{ current: selected === hash }"
          >
            <button
              class="entry-button"
              :aria-pressed="selected === hash"
              :title="title"
              @click="selected = hash"
            >
              <time>{{ time }}</time>
              <GitCommitHorizontal />
              <span class="subject">{{ title }}</span>
              <span class="hash">{{ hash }}</span>
              <span class="added">+{{ plus }}</span>
              <span class="removed">−{{ minus }}</span>
            </button>
            <button
              class="repo-link"
              :aria-label="'打开项目 ' + repos[project][0]"
              @click="$emit('project', project)"
            >
              <i class="dot" :style="{ background: repos[project][3] }" />{{ repos[project][0] }}
            </button>
          </div>
        </template>
      </template>
    </template>
  </div>
</template>

<style scoped>
.activity {
  container-type: inline-size;
  border-bottom: 1px solid var(--line);
}
.activity button {
  border-radius: 0;
  transform: none;
}
.activity button:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: -2px;
}
.period {
  width: 100%;
  height: 31px;
  padding: 0 16px;
  background: #f7f8fa;
  color: #525967;
  font-size: 13px;
  gap: 9px;
}
.period span,
time,
.hash {
  color: #777e8f;
  font-size: 12px;
}
.period:hover {
  background: #f1f2f6;
}
.period svg {
  width: 14px;
  transition: transform 150ms ease;
}
.period[aria-expanded='false'] svg {
  transform: rotate(-90deg);
}
.entry {
  --repo: clamp(108px, 14cqw, 156px);
  --hash: 80px;
  --pad: 16px;
  height: clamp(35px, calc((100vh - 445px) / 13), 43px);
  position: relative;
  border-top: 1px solid #eff0f4;
  transition: background 0.12s;
}
.entry:hover {
  background: #f8f9fc;
}
.entry.current {
  background: #eff0ff;
  box-shadow: inset 3px 0 var(--blue);
}
.entry-button {
  display: grid;
  width: 100%;
  height: 100%;
  background: transparent;
  grid-template-columns: 48px 26px minmax(0, 1fr) var(--repo) var(--hash) 42px 34px;
  align-items: center;
  gap: 0;
  text-align: left;
  padding: 0 var(--pad);
  font-size: 13px;
  color: #282d37;
}
.entry-button svg {
  width: 16px;
  color: #98a0b0;
}
.current svg {
  color: var(--blue);
}
.subject {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  padding-right: 10px;
}
.hash {
  grid-column: 5;
}
.added,
.removed,
.hash {
  font:
    12px Consolas,
    monospace;
}
.added,
.removed {
  text-align: right;
  color: #108456;
}
.removed {
  color: #cc4949;
}
.repo-link {
  position: absolute;
  top: 0;
  height: 100%;
  right: calc(var(--pad) + var(--hash) + 76px);
  width: var(--repo);
  padding: 0;
  font-size: 12px;
  color: #555d6b;
}
.repo-link:hover {
  color: var(--blue);
  text-decoration: underline;
  background: none;
}
@container (max-width:640px) {
  .entry {
    --pad: 8px;
    --repo: 98px;
    --hash: 60px;
  }
  .period {
    padding-left: 8px;
  }
}
@container (max-width:530px) {
  .entry {
    --hash: 0px;
  }
  .hash {
    visibility: hidden;
  }
}
</style>
