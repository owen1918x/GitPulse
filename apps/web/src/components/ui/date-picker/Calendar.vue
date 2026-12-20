<script setup lang="ts">
import type { DateValue } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';
import {
  CalendarCell,
  CalendarCellTrigger,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHead,
  CalendarGridRow,
  CalendarHeadCell,
  CalendarHeader,
  CalendarHeading,
  CalendarNext,
  CalendarPrev,
  CalendarRoot,
} from 'reka-ui';
import { Button } from '../button';

// Adapted from shadcn-vue new-york-v4 Calendar. Date entry is handled by the field.
defineProps<{
  value?: DateValue
  initial: DateValue
  min?: DateValue
  max?: DateValue
  today: string
}>();
const emit = defineEmits<{ choose: [day: string] }>();
function choose(date?: DateValue) {
  if (date)
    emit('choose', date.toString());
}
</script>

<template>
  <CalendarRoot
    v-slot="{ grid, weekDays }"
    data-slot="calendar"
    class="calendar-panel"
    locale="zh-CN"
    calendar-label="选择日期"
    :week-starts-on="1"
    weekday-format="narrow"
    fixed-weeks
    initial-focus
    prevent-deselect
    :model-value="value"
    :default-placeholder="initial"
    :min-value="min"
    :max-value="max"
    @update:model-value="choose"
  >
    <CalendarHeader class="month-heading">
      <CalendarPrev as-child>
        <Button variant="ghost" uniform type="button" aria-label="上个月">
          <ChevronLeft />
        </Button>
      </CalendarPrev>
      <CalendarHeading class="font-semibold" />
      <CalendarNext as-child>
        <Button variant="ghost" uniform type="button" aria-label="下个月">
          <ChevronRight />
        </Button>
      </CalendarNext>
    </CalendarHeader>
    <CalendarGrid v-for="month in grid" :key="month.value.toString()">
      <CalendarGridHead>
        <CalendarGridRow>
          <CalendarHeadCell v-for="day in weekDays" :key="day">
            {{ day }}
          </CalendarHeadCell>
        </CalendarGridRow>
      </CalendarGridHead>
      <CalendarGridBody>
        <CalendarGridRow v-for="week in month.rows" :key="week[0].toString()">
          <CalendarCell v-for="d in week" :key="d.toString()" :date="d">
            <CalendarCellTrigger
              as="button"
              type="button"
              :day="d"
              :month="month.value"
              :data-current="d.toString() === today || undefined"
            />
          </CalendarCell>
        </CalendarGridRow>
      </CalendarGridBody>
    </CalendarGrid>
  </CalendarRoot>
</template>

<style scoped>
.month-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.calendar-panel table {
  table-layout: fixed;
  animation: appear 130ms ease-out;
}
.calendar-panel :is(th, td) {
  padding: 1px;
  text-align: center;
  border: 0;
}
.calendar-panel th {
  height: 28px;
  font-weight: 400;
}
.calendar-panel :is(th, tr:hover) {
  background: transparent;
}
.calendar-panel td button {
  position: relative;
  width: 100%;
  padding: 0;
  min-height: 32px;
  border: 0;
  font-weight: 400;
  cursor: var(--cursor-interaction);
}
.calendar-panel [data-outside-view] {
  color: var(--sub);
  opacity: 0.65;
}
.calendar-panel [data-disabled] {
  opacity: 0.28;
  cursor: not-allowed;
}
.calendar-panel [data-current]::after {
  content: '';
  position: absolute;
  bottom: 2px;
  border-radius: 100%;
  width: 3px;
  height: 3px;
  background: currentColor;
}
.calendar-panel td button[data-selected] {
  background: var(--mine);
  color: var(--inverse);
  font-weight: 600;
  opacity: 1;
}
.calendar-panel td button:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: -1px;
}
</style>
