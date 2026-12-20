<script setup lang="ts">
import { getLocalTimeZone, parseDate, today as systemToday } from '@internationalized/date';
import { CalendarDays } from 'lucide-vue-next';
import { computed, ref, useId, watch } from 'vue';
import { Button } from '../button';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '../popover';
import Calendar from './Calendar.vue';

const props = defineProps<{
  label: string
  required?: boolean
  disabled?: boolean
  today?: string
  min?: string
  max?: string
}>();
const emit = defineEmits<{ change: [date: string] }>();
const value = defineModel<string>({ required: true });
const open = ref(false);
const field = ref<HTMLInputElement>();
const draft = ref(value.value);
const errorId = useId();
const editing = ref(false);
function parse(s?: string) {
  if (!s)
    return;
  try {
    return parseDate(s);
  }
  catch {
    return undefined;
  }
}
const today = computed(() => props.today || systemToday(getLocalTimeZone()).toString());
const minDate = computed(() => parse(props.min));
const maxDate = computed(() => parse(props.max));
const selected = computed(() => parse(value.value));
const initial = computed(() => {
  const date = selected.value ?? parseDate(today.value);
  if (minDate.value && date.compare(minDate.value) < 0)
    return minDate.value;
  if (maxDate.value && date.compare(maxDate.value) > 0)
    return maxDate.value;
  return date;
});
function problem(s: string) {
  if (!parse(s))
    return '请输入有效日期，格式为 YYYY-MM-DD';
  if (props.min && s < props.min)
    return `日期不能早于 ${props.min}`;
  if (props.max && s > props.max)
    return `日期不能晚于 ${props.max}`;
  return '';
}
const error = computed(() => problem(draft.value));
watch([field, error], () => field.value?.setCustomValidity(error.value), { flush: 'post' });
function restore() {
  draft.value = value.value;
  editing.value = false;
}
watch(value, restore);
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) {
      open.value = false;
      restore();
    }
  },
);
function apply(day: string) {
  if (props.disabled || problem(day))
    return;
  draft.value = day;
  editing.value = false;
  open.value = false;
  if (day === value.value)
    return;
  value.value = day;
  emit('change', day);
}
function finish() {
  if (open.value)
    return;
  editing.value = false;
  if (!error.value)
    apply(draft.value);
  else if (!field.value?.form)
    restore();
}
function showCalendar() {
  finish();
  open.value = true;
}
function type(e: Event) {
  editing.value = true;
  draft.value = (e.target as HTMLInputElement).value;
  if (/^\d{8}$/.test(draft.value))
    draft.value = draft.value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverAnchor
      class="date-picker"
      data-slot="date-picker"
      :data-disabled="disabled || undefined"
    >
      <input
        ref="field"
        type="text"
        :value="draft"
        autocomplete="off"
        :disabled="disabled"
        :aria-label="label"
        :required="required"
        placeholder="YYYY-MM-DD" size="12"
        :aria-invalid="!!error && !editing"
        :aria-describedby="error && !editing ? errorId : undefined"
        @input="type"
        @blur="finish"
        @keydown.enter.prevent="finish"
        @keydown.esc="restore"
        @keydown.alt.down.prevent="showCalendar"
      >
      <PopoverTrigger as-child>
        <Button
          type="button"
          variant="ghost" uniform
          :disabled="disabled"
          :aria-label="`打开${label}日历`"
        >
          <CalendarDays />
        </Button>
      </PopoverTrigger>
      <small v-if="error && !editing" :id="errorId" class="date-error" role="alert">{{
        error
      }}</small>
    </PopoverAnchor>
    <PopoverContent
      class="date-menu"
      :aria-label="`${label}日历`"
      align="start"
      :collision-padding="10"
      @open-auto-focus.prevent
    >
      <Calendar
        :value="selected"
        :initial="initial"
        :min="minDate"
        :max="maxDate"
        :today="today"
        @choose="apply"
      />
      <div class="date-footer">
        <small>{{ today }}</small><Button type="button" variant="link" :disabled="!!problem(today)" @click="apply(today)">
          今天
        </Button>
      </div>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
.date-picker {
  position: relative;
  display: inline-flex;
  min-width: 136px;
  align-items: center;
  flex-wrap: wrap;
  color: var(--ink);
}
.date-picker input {
  width: 100%;
  padding-right: 34px;
  font-variant-numeric: tabular-nums;
}
.date-picker input[aria-invalid='true'] {
  border-color: var(--red);
}
.date-picker button {
  position: absolute;
  right: 2px;
  top: 1px;
  width: 30px;
  min-height: 30px;
}
.date-picker button svg {
  width: 16px;
  height: 16px;
}
.date-picker[data-disabled] {
  opacity: 0.55;
}
.date-picker button[aria-expanded='true'] {
  background: var(--accent);
  color: var(--blue);
}
.date-error {
  color: var(--red);
  width: 100%;
  padding-top: 4px;
}
:global(.date-menu) {
  width: min(284px, calc(100vw - 22px));
  padding: 10px 12px 4px;
  max-height: var(--reka-popover-content-available-height);
  overflow: auto;
}
.date-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: var(--hairline) solid var(--color-border);
  padding: 4px 4px 0;
  margin-top: 8px;
}
</style>
