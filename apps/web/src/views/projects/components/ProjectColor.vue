<script setup lang="ts">
import { Check, ChevronDown } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { Button, Input, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';

const color = defineModel<string>({ required: true });
const open = ref(false);
const draft = ref('');
const palette = [
  '#4b60db',
  '#2563eb',
  '#0284c7',
  '#0891b2',
  '#0a9a79',
  '#16a34a',
  '#ca8a04',
  '#ea580c',
  '#e11d48',
  '#c026d3',
  '#7c3aed',
  '#64748b',
];
const valid = computed(() => /^#[0-9a-f]{6}$/i.test(draft.value));
function choose(value: string) {
  color.value = value;
  open.value = false;
}
</script>

<template>
  <div class="field">
    项目颜色
    <Popover v-model:open="open" @update:open="draft = color">
      <PopoverTrigger as-child>
        <Button type="button" variant="outline" aria-label="项目颜色">
          <i :style="{ backgroundColor: color }" />{{ color }}<ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="选择项目颜色" class="palette">
        <div class="swatches">
          <Button
            v-for="item in palette"
            :key="item"
            type="button"
            variant="outline"
            :aria-label="item"
            :aria-pressed="item === color"
            :style="{ backgroundColor: item }"
            @click="choose(item)"
          >
            <Check v-if="item === color" />
          </Button>
        </div>
        <div class="toolbar">
          <Input
            v-model="draft"
            aria-label="十六进制颜色"
            :aria-invalid="!valid"
            :aria-describedby="valid ? undefined : 'color-error'"
            maxlength="7"
            placeholder="#4b60db"
            @keydown.enter.prevent="valid && choose(draft)"
          /><Button type="button" :disabled="!valid" @click="choose(draft)">
            应用
          </Button>
        </div>
        <p v-if="!valid" id="color-error" role="status" class="danger small">
          请用六位十六进制色值，如 #4b60db。
        </p>
      </PopoverContent>
    </Popover>
  </div>
</template>

<style scoped>
.field {
  display: grid;
  gap: 5px;
  font-size: 13px;
}
.field i {
  width: 14px;
  height: 14px;
  border-radius: var(--radius-xs);
}
.field svg {
  margin-left: auto;
  color: var(--sub);
}
.swatches {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 7px;
  margin-bottom: 12px;
}
.swatches button {
  min-height: 28px;
  padding: 0;
  color: white;
  border: 0;
}
.swatches button[aria-pressed='true'] {
  box-shadow:
    0 0 0 2px var(--raised),
    0 0 0 3px var(--ink);
}
.swatches button:hover {
  box-shadow:
    0 0 0 2px var(--paper),
    0 0 0 3px var(--weak);
}
.toolbar input {
  flex: 1;
}
</style>
