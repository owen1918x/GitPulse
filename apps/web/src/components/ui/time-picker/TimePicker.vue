<script setup lang="ts">
import { parseTime } from '@internationalized/date';
import { Clock3 } from 'lucide-vue-next';
import { TimeFieldInput, TimeFieldRoot } from 'reka-ui';
import { computed, ref, watch } from 'vue';
import { Button } from '../button';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import TimeColumn from './TimeColumn.vue';

const props = defineProps<{ label: string, disabled?: boolean, required?: boolean }>();
const value = defineModel<string>({ required: true });
const open = ref(false);
const hour = ref(0);
const minute = ref(0);
const parsed = computed(() => (value.value ? parseTime(value.value) : null));
function format(h: number, m: number) {
  return [h, m].map(n => String(n).padStart(2, '0')).join(':');
}
watch(open, (show) => {
  if (!show)
    return;
  hour.value = parsed.value?.hour ?? 0;
  minute.value = parsed.value?.minute ?? 0;
});
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled)
      open.value = false;
  },
);
function apply() {
  if (!props.disabled)
    value.value = format(hour.value, minute.value);
  open.value = false;
}
</script>

<template>
  <div class="clock" :class="{ disabled }" data-slot="time-picker">
    <TimeFieldRoot
      v-slot="{ segments }"
      :aria-label="label"
      :hour-cycle="24"
      granularity="minute"
      locale="zh-CN"
      class="segments"
      :model-value="parsed"
      :required="required"
      :disabled="disabled"
      @update:model-value="t => (value = t ? format(t.hour, t.minute) : '')"
    >
      <TimeFieldInput v-for="seg in segments" :key="seg.part" :part="seg.part" class="part">
        {{
          seg.value
        }}
      </TimeFieldInput>
    </TimeFieldRoot>
    <Popover v-model:open="open">
      <PopoverTrigger as-child>
        <Button
          type="button"
          variant="ghost" uniform
          class="trigger"
          :aria-label="`选择${label}`"
          :disabled="disabled"
        >
          <Clock3 />
        </Button>
      </PopoverTrigger>
      <PopoverContent :aria-label="label" align="end" :collision-padding="10" class="time-panel">
        <div class="heading">
          {{ label }}<strong>{{ format(hour, minute) }}</strong>
        </div>
        <div class="columns">
          <TimeColumn v-model="hour" label="小时" :count="24" />
          <TimeColumn v-model="minute" label="分钟" :count="60" />
        </div>
        <footer>
          <Button type="button" variant="outline" @click="open = false">
            取消
          </Button>
          <Button type="button" @click="apply">
            确定
          </Button>
        </footer>
      </PopoverContent>
    </Popover>
  </div>
</template>

<style scoped>
.clock,
.segments,
.heading,
footer {
  display: flex;
  align-items: center;
}
.clock {
  padding: 0 3px 0 8px;
  min-height: 33px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border-strong);
  background: var(--paper);
  transition:
    border-color 0.14s,
    box-shadow 0.14s;
  gap: 10px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.clock.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.clock:focus-within {
  border-color: var(--blue);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--blue) 14%, transparent);
}
.segments {
  flex: 1;
  color: var(--ink);
}
.part:not([data-reka-time-field-segment='literal']) {
  padding: 1px 3px;
  border-radius: 4px;
  outline: none;
  caret-color: transparent;
}
.part:focus {
  color: var(--blue);
  background: var(--accent);
}
.trigger {
  width: 27px;
  min-height: 27px;
}
.trigger svg {
  width: 15px;
  height: 15px;
}
.trigger[aria-expanded='true'] {
  color: var(--blue);
  background: var(--accent);
}
:global(.time-panel) {
  width: min(228px, 92vw);
  padding: 12px;
  max-height: var(--reka-popover-content-available-height);
  overflow: auto;
}
.heading {
  justify-content: space-between;
  padding: 0 4px 9px;
}
.heading strong {
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-block: var(--hairline) solid var(--color-border);
}
footer {
  justify-content: flex-end;
  gap: 8px;
  padding-top: 10px;
}
</style>
