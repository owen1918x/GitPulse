<script setup>
import { computed, ref } from 'vue';
import { dateAt, sum } from './data';
const props = defineProps({
  rows: Array,
  n: Number,
  compare: Boolean,
  bar: Boolean,
  dense: Boolean,
});
const emit = defineEmits(['inspect']);
const hover = ref(null);
const days = computed(() =>
  Array.from({ length: props.n }, (_, i) => {
    const offset = props.n - 1 - i;
    return {
      date: dateAt(offset),
      value: sum(props.rows.filter(r => r.i === offset)),
      prev: sum(props.rows.filter(r => r.i === offset + props.n)),
    };
  }),
);
const max = computed(() =>
  Math.max(
    400,
    Math.ceil(
      Math.max(...days.value.map(p => Math.max(p.value, props.compare ? p.prev : 0))) / 400,
    ) * 400,
  ),
);
const x = i => ((i + 0.5) * 1000) / props.n,
  y = n => 174 - (n / max.value) * 164;
function path(k) {
  return days.value.map((r, i) => (i ? 'L' : 'M') + x(i) + ',' + y(r[k])).join(' ');
}
</script>
<template>
  <div class="plot">
    <div class="axis">
      <span v-for="v in [4, 3, 2, 1, 0]" :key="v">{{
        ((v * max) / 4).toLocaleString('en-US')
      }}</span>
    </div>
    <div class="graph" @mouseleave="hover = null">
      <svg
        viewBox="0 0 1000 182"
        preserveAspectRatio="none"
        width="100%"
        height="100%"
        aria-label="每日变更行数"
      >
        <defs>
          <linearGradient id="area" x2="0" y2="1">
            <stop stop-color="var(--blue)" stop-opacity=".14" />
            <stop offset="1" stop-color="var(--blue)" stop-opacity=".005" />
          </linearGradient>
        </defs>
        <path
          v-for="i in [0, 1, 2, 3, 4]"
          :key="i"
          :d="'M0 ' + y((max * i) / 4) + 'h1000'"
          stroke="var(--line)"
          stroke-dasharray="3 3"
        />
        <path
          v-if="compare"
          :d="path('prev')"
          fill="none"
          stroke="var(--weak)"
          stroke-width="1.6"
          stroke-dasharray="5 5"
        />
        <template v-if="bar === dense">
          <path :d="path('value') + ' V174 H' + x(0) + 'Z'" fill="url(#area)" />
          <path
            :d="path('value')"
            fill="none"
            stroke="var(--blue)"
            stroke-width="2.2"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
          />
        </template>
        <g v-for="(r, i) of days" :key="i">
          <rect
            v-if="bar !== dense"
            :x="x(i) - 250 / n"
            :y="y(r.value)"
            :width="500 / n"
            :height="174 - y(r.value)"
            rx="3"
            fill="var(--blue)"
          />
          <line
            v-if="hover === i"
            :x1="x(i)"
            y1="4"
            :x2="x(i)"
            y2="174"
            stroke="var(--weak)"
            stroke-dasharray="3 3"
          />
          <rect
            :x="(1000 * i) / n"
            y="0"
            :width="1000 / n"
            height="182"
            fill="transparent"
            @mouseenter="hover = i"
            @click="emit('inspect', r.date)"
          />
        </g>
      </svg>
      <template v-for="(r, i) in days" :key="i">
        <span
          v-if="bar === dense && (hover === i || i === days.length - 1)"
          class="tip-dot"
          :style="{ left: x(i) / 10 + '%', top: y(r.value) / 1.82 + '%' }"
        ></span>
        <small v-if="n <= 14 || i % Math.ceil(n / 9) === 0" :style="{ left: x(i) / 10 + '%' }">{{
          r.date.slice(5).replace('-', '/')
        }}</small>
      </template>
      <div
        v-if="hover != null"
        class="tooltip"
        :style="{ left: 'clamp(65px,' + x(hover) / 10 + '%,100% - 65px)' }"
      >
        {{ days[hover].date }}<strong>{{ days[hover].value.toLocaleString() }} 行</strong>
      </div>
    </div>
  </div>
</template>
<style scoped>
.plot {
  display: flex;
  width: 100%;
  height: 192px;
  gap: 12px;
  margin: 18px 0 30px;
  position: relative;
  color: var(--sub);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
}
.axis {
  min-width: 33px;
  display: flex;
  justify-content: space-between;
  flex-direction: column;
  text-align: right;
  padding: 4px 0 1px;
}
.graph {
  position: relative;
  flex: 1;
  min-width: 0;
  cursor: crosshair;
}
.graph small {
  position: absolute;
  top: 101%;
  transform: translateX(-50%);
  font-size: 11px;
}
.tip-dot {
  position: absolute;
  border: 2px solid var(--paper);
  box-shadow: 0 0 0 1px var(--blue);
  background: var(--blue);
  width: 10px;
  height: 10px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  pointer-events: none;
}
.tooltip {
  position: absolute;
  top: 10%;
  background: var(--ink);
  color: var(--paper);
  padding: 9px 13px;
  transform: translateX(-50%);
  border-radius: 7px;
  pointer-events: none;
}
.tooltip strong {
  display: block;
  font-size: 14px;
  margin-top: 4px;
}
</style>
