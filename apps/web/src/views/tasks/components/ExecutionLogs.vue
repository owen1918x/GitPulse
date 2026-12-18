<script setup lang="ts">
import { FileClock } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { Button, Input } from '@/components/ui';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { tab, state, sync, busy } = usePreferences();
const search = ref('');
const logs = computed(() =>
  state.logs.filter(
    l =>
      (tab.value !== '失败任务' || /失败|降级/.test(l.type + l.message))
      && (l.message + l.type).toLowerCase().includes(search.value.toLowerCase()),
  ),
);
const failed = computed(() => state.projects.filter(p => p.enabled && p.error));
</script>

<template>
  <section class="panel stack">
    <div v-if="tab === '失败任务' && failed.length" class="warning toolbar">
      {{ failed.length }} 个项目同步异常
      <Button
        variant="outline"
        :disabled="busy"
        @click="
          sync(
            false,
            failed.map(p => p.id),
          )
        "
      >
        重试失败项目
      </Button>
    </div>
    <div class="toolbar">
      <FileClock class="symbol" />
      <h2>{{ tab }}</h2>
      <div class="grow" />
      <Input v-model="search" type="search" placeholder="搜索最近 250 条日志" />
    </div>
    <div v-if="!logs.length" class="empty">
      暂无匹配的任务记录
    </div>
    <div v-else class="scroll">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>执行时间</TableHead>
            <TableHead>类型</TableHead>
            <TableHead>详情</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="(log, i) in logs" :key="i">
            <TableCell>{{ new Date(log.time).toLocaleString('zh-CN', { timeZone: state.config.zone }) }}</TableCell>
            <TableCell>
              <span class="pill" :class="{ warning: /失败|降级/.test(log.type) }">{{
                log.type
              }}</span>
            </TableCell>
            <TableCell>{{ log.message }}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  </section>
</template>
