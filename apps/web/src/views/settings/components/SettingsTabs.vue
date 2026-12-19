<script setup lang="ts">
import { LoaderCircle, Save, Undo2 } from 'lucide-vue-next';
import { Button } from '@/components/ui';
import { moveCategoryFocus } from '@/components/ui/categoryFocus';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';

defineProps<{ title: string }>();
const { state, tabs, tab, busy, save, dirty, discard } = usePreferences();
</script>

<template>
  <div class="page-head preference-head">
    <h1>{{ title }}</h1>
    <div class="toolbar preference-actions">
      <slot name="actions" />
      <template v-if="dirty">
        <small role="status">有未保存的更改</small>
        <Button variant="outline" :disabled="busy" @click="discard">
          <Undo2 />撤销更改
        </Button>
      </template>
      <Button
        v-if="dirty || !['执行记录', '失败任务'].includes(tab)"
        :disabled="busy || !dirty"
        @click="save"
      >
        <LoaderCircle v-if="busy" class="spin" /><Save v-else />保存设置
      </Button>
    </div>
  </div>
  <div class="preference-layout">
    <div class="content">
      <SelectionRail
        class="tab-strip"
        :aria-label="title"
        @keydown="moveCategoryFocus"
      >
        <Button
          v-for="item in tabs"
          :key="item"
          variant="outline"
          :aria-pressed="tab === item"
          @click="tab = item"
        >
          {{ item }}<span v-if="item === '执行记录'">{{ state.logs.length }}</span>
        </Button>
      </SelectionRail><slot />
    </div>
  </div>
</template>
