<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next';
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxPortal,
  ComboboxRoot,
} from 'reka-ui';
import { Input } from './input';

defineOptions({ inheritAttrs: false });
defineProps<{ options: readonly string[] }>();
const text = defineModel<string>({ required: true });
function choose(value: unknown) {
  if (typeof value === 'string')
    text.value = value;
}
</script>

<template>
  <Input v-if="!options.length" v-model="text" v-bind="$attrs" />
  <ComboboxRoot
    v-else
    class="suggest"
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    open-on-click
    @update:model-value="choose"
  >
    <ComboboxAnchor class="anchor">
      <ComboboxInput v-model="text" v-bind="$attrs" autocomplete="off" />
      <ChevronDown :size="15" />
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        position="popper" align="start"
        :side-offset="4"
        :collision-padding="10"
        class="suggestions"
        data-slot="popover-content"
      >
        <ComboboxEmpty class="muted small p-2">
          使用输入的内容
        </ComboboxEmpty>
        <ComboboxItem
          v-for="value in new Set(options)"
          :key="value"
          data-slot="select-item"
          :value="value"
        >
          {{ value }}
        </ComboboxItem>
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>
</template>

<style scoped>
.suggest {
  min-width: 0;
}
.anchor {
  display: flex;
  position: relative;
  align-items: center;
}
.anchor input {
  width: 100%;
  padding-right: 30px;
}
.anchor svg {
  position: absolute;
  right: 10px;
  pointer-events: none;
  color: var(--sub);
}
:global(.suggestions) {
  z-index: 60;
  width: var(--reka-combobox-trigger-width);
  max-width: calc(100vw - 24px);
  max-height: min(280px, var(--reka-combobox-content-available-height));
  overflow: auto;
  padding: 4px;
}
.suggestions [data-slot='select-item'] {
  outline: none;
}
</style>
