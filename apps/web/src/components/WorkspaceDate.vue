<script setup lang="ts">
import { day } from '@gitpulse/shared';
import { useNow } from '@vueuse/core';
import { computed } from 'vue';
import { useApp } from '@/client';
import DatePicker from '@/components/ui/date-picker/DatePicker.vue';

defineProps<{ label: string }>();
const { state } = useApp();
const now = useNow({ interval: 30000 });
const today = computed(() => day(now.value, state.config.zone));
const date = defineModel<string>({ required: true });
</script>

<template>
  <DatePicker v-model="date" :today="today" :label="label" />
</template>
