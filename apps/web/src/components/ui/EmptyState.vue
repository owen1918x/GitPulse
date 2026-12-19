<script setup lang="ts">
import type { Component } from 'vue';
import { CircleAlert, LoaderCircle } from 'lucide-vue-next';

defineProps<{
  title: string
  description?: string
  icon?: Component
  kind?: 'loading' | 'error'
}>();
</script>

<template>
  <div class="empty-state">
    <div :role="kind === 'error' ? 'alert' : 'status'" class="message">
      <LoaderCircle v-if="kind === 'loading'" class="spin" :size="20" aria-hidden="true" />
      <CircleAlert v-else-if="kind === 'error'" class="failure" :size="22" aria-hidden="true" />
      <component :is="icon" v-else-if="icon" :size="24" aria-hidden="true" />
      <h3>{{ title }}</h3>
      <p v-if="description">
        {{ description }}
      </p>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.empty-state,
.message {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 14px;
  min-width: 0;
  color: var(--sub);
}
.empty-state {
  padding: clamp(36px, 9vh, 96px) 12px 28px;
  overflow-wrap: anywhere;
}
.message {
  gap: 7px;
  max-width: 32em;
}
.message h3,
.message p {
  margin: 0;
}
.message h3 {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}
.message p {
  font-size: 13px;
  line-height: 1.65;
  text-wrap: pretty;
}
.failure {
  color: var(--red);
}
:root[data-density='compact'] .empty-state {
  padding-top: clamp(28px, 6vh, 64px);
}
</style>
