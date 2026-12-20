<script setup lang="ts">
import { Bell, ChevronRight } from 'lucide-vue-next';
import { computed } from 'vue';
import { useApp } from '@/client';
import { Button, Popover, PopoverContent, PopoverTrigger, TooltipHint } from '@/components/ui';
import { useDiscovery } from '@/stores/discovery';
import { invalidFilters } from '@/stores/workspace';
import { awaitingReview, syncFailed } from '@/utils/pending';
import { detailsHidden } from './desktop';

const open = defineModel<boolean>({ required: true });
const { state } = useApp();
const discovery = useDiscovery();
const sections = computed(() =>
  [
    {
      title: '报告计划待处理',
      issue: true,
      items: (state.config.plans ?? []).filter(p => p.issue).map(p => ({ id: p.id, title: p.name, text: p.issue, to: { path: '/tasks', query: { plan: p.id } } })),
    },
    {
      title: '筛选范围待调整',
      issue: true,
      items: invalidFilters.value,
    },
    {
      title: '同步异常',
      issue: true,
      items: state.projects
        .filter(syncFailed)
        .map(p => ({
          id: p.id,
          title: p.name,
          text: p.error,
          to: { path: '/projects', query: { id: p.id } },
        })),
    },
    {
      title: '新项目待确认',
      items: discovery.pending.map(p => ({
        id: p.id,
        title: p.name,
        text: p.path,
        to: { path: '/projects', query: { scan: '1' } },
      })),
    },
    {
      title: '发送待核实',
      issue: true,
      items: reports('结果待核实'),
    },
    {
      title: '报告待审核',
      items: reports('待审核'),
    },
    {
      title: '正在执行',
      items: state.tasks.map(t => ({
        id: t.id,
        title: t.name,
        text: t.paused ? `已暂停 · ${t.message}` : t.message,
        to: { path: '/tasks', query: { task: t.id } },
      })),
    },
  ].filter(group => group.items.length),
);
function reports(delivery: string) {
  return state.reports
    .filter(r => delivery === '待审核' ? awaitingReview(r) : r.delivery === delivery)
    .map(r => ({
      id: r.id,
      title: r.title,
      text: `V${r.version} · ${r.state}`,
      to: { path: '/reports', query: { report: r.id } },
    }));
}
const count = computed(() => sections.value.reduce((sum, group) => sum + group.items.length, 0));
function close(path: string) {
  if (path === '/tasks')
    detailsHidden.value = false;
  open.value = false;
}
</script>

<template>
  <Popover v-model:open="open">
    <TooltipHint label="通知">
      <PopoverTrigger as-child>
        <Button variant="ghost" uniform aria-label="通知" :aria-description="`${count} 条通知`">
          <Bell /><i v-if="count" class="dot" />
        </Button>
      </PopoverTrigger>
    </TooltipHint>
    <PopoverContent class="w-auto p-0" align="end" aria-label="通知">
      <div class="notifications">
        <header>
          通知 <small v-if="count">{{ count }}</small>
        </header>
        <p v-if="!count">
          暂时没有待处理事项
        </p>
        <div v-else class="inbox">
          <section v-for="group in sections" :key="group.title">
            <h3 :class="{ issue: group.issue }">
              {{ group.title }}<span v-if="group.items.length > 1"> · {{ group.items.length }}</span>
            </h3>
            <RouterLink
              v-for="item in group.items"
              :key="item.id"
              :to="item.to"
              @click="close(item.to.path)"
            >
              <span>{{ item.title }}<small v-if="item.text">{{ item.text }}</small></span>
              <ChevronRight :size="14" />
            </RouterLink>
          </section>
        </div>
      </div>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
.notifications {
  width: min(344px, 90vw);
  overflow-wrap: anywhere;
}
header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 12px 16px;
  font-size: 14px;
  font-weight: 600;
  border-bottom: var(--hairline) solid var(--color-border);
}
.inbox {
  max-height: min(60vh, 480px);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 6px 6px;
  scrollbar-width: thin;
}
p {
  margin: 0;
  padding: 26px 16px;
  color: var(--sub);
  text-align: center;
}
section + section {
  border-top: var(--hairline) solid var(--color-border-subtle);
  margin-top: 5px;
}
h3 {
  color: var(--sub);
  font-weight: 500;
  font-size: 12px;
  padding: 10px 10px 3px;
}
.issue {
  color: var(--red);
}
a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--ink);
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  font-weight: 500;
}
small {
  display: block;
  color: var(--sub);
  font-weight: 400;
  line-height: 1.55;
}
a small {
  margin-top: 2px;
}
svg {
  color: var(--sub);
}
a:hover,
a:focus-visible {
  background: var(--soft);
}
a:focus-visible {
  outline-offset: -2px;
}
</style>
