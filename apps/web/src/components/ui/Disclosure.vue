<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './collapsible';
</script>

<template>
  <Collapsible class="disclosure">
    <CollapsibleTrigger type="button">
      <ChevronRight /><slot name="title" />
    </CollapsibleTrigger>
    <CollapsibleContent>
      <div class="body">
        <slot />
      </div>
    </CollapsibleContent>
  </Collapsible>
</template>

<style scoped>
.disclosure > button {
  justify-content: flex-start;
  background: none;
  border: 0;
  padding-inline: 6px;
  width: 100%;
  color: var(--sub);
}
.disclosure > button:hover {
  background: var(--soft);
  color: var(--ink);
}
.disclosure svg {
  transition: transform 0.16s var(--ease-out);
}
.disclosure button[data-state='open'] svg {
  transform: rotate(90deg);
}
.body {
  display: grid;
  gap: 10px;
  padding: 8px;
  min-width: 0;
}
.disclosure :deep([data-slot='collapsible-content']) {
  overflow: hidden;
  animation: expand 180ms var(--ease-out);
}
.disclosure :deep([data-slot='collapsible-content'][data-state='closed']) {
  animation: collapse 140ms ease-in;
}
@keyframes expand {
  from {
    height: 0;
    opacity: 0;
  }
  to {
    height: var(--reka-collapsible-content-height);
    opacity: 1;
  }
}
@keyframes collapse {
  from {
    height: var(--reka-collapsible-content-height);
  }
  to {
    height: 0;
    opacity: 0;
  }
}
</style>
