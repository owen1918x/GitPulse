<script setup lang="ts">
import type { HTMLAttributes, InputHTMLAttributes } from 'vue';
import { useVModel } from '@vueuse/core';
import { cn } from '@/lib/utils';

const props = defineProps<{
  class?: HTMLAttributes['class']
  type?: InputHTMLAttributes['type']
  modelValue?: string | number
  defaultValue?: string | number
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string | number] }>();
const model = useVModel(props, 'modelValue', emit, {
  passive: true,
  defaultValue: props.defaultValue,
});
</script>

<template>
  <input
    v-model="model"
    :type="type"
    data-slot="input"
    :class="
      cn(
        'min-w-0 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-[var(--danger)]!',
        props.class,
      )
    "
  >
</template>
