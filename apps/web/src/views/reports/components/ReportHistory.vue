<script setup lang="ts">
import type { Report } from '@gitpulse/shared';
import { ListFilter, Search } from 'lucide-vue-next';
import { ref } from 'vue';
import { Button, Input, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import { useReports } from '../composables/useReports';

const emit = defineEmits<{ selected: [] }>();
const { status, query, current, recent, open, busy } = useReports();
const filtering = ref(false);
const statuses = ['全部', '草稿', '已确认', '已归档', '待审核', '已发送'];
function period(report: Report) {
  const { from, to } = report.filter;
  const short = (d: string) => d.slice(5).replace('-', '/');
  const end = from.slice(0, 4) === to.slice(0, 4) ? short(to) : to.replaceAll('-', '/');
  return from === to ? short(from) : `${short(from)} – ${end}`;
}
async function select(report: Report) {
  if (await open(report))
    emit('selected');
}
</script>

<template>
  <aside class="history" aria-label="报告历史">
    <div class="tools">
      <h2>报告历史</h2>
      <small>{{ recent.length }}</small>
      <Popover v-model:open="filtering">
        <PopoverTrigger as-child>
          <Button
            variant="ghost"
            aria-label="按状态筛选报告"
            title="按状态筛选报告"
            :class="{ active: status !== '全部' }"
          >
            <ListFilter :size="15" />{{ status === '全部' ? '' : status }}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" class="w-auto p-0" aria-label="报告状态">
          <div class="filters">
            <Button
              v-for="item in statuses"
              :key="item"
              variant="ghost"
              :aria-pressed="status === item"
              @click="
                status = item;
                filtering = false;
              "
            >
              {{ item }}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
    <label class="search"><Search :size="14" /><Input
      v-model="query"
      type="search"
      aria-label="搜索报告"
      placeholder="搜索标题或正文"
      @keydown.esc.stop="query = ''"
    /></label>
    <div class="results">
      <div v-if="!recent.length" class="none">
        没有符合条件的报告
        <Button
          variant="link"
          @click="
            query = '';
            status = '全部';
          "
        >
          清除筛选
        </Button>
      </div>
      <template v-for="(r, i) in recent" :key="r.id">
        <div
          v-if="r.filter.from.slice(0, 4) !== recent[i - 1]?.filter.from.slice(0, 4)"
          class="year"
        >
          {{ r.filter.from.slice(0, 4) }} 年
        </div>
        <button
          class="entry"
          :aria-current="r.series === current?.series ? 'true' : undefined"
          :title="`${r.title} · V${r.version}`"
          :disabled="busy"
          @click="select(r)"
        >
          <strong><span>{{ r.kind }}</span>{{ period(r) }}</strong>
          <small>V{{ r.version }} · {{ r.state
          }}<span v-if="r.delivery !== '未发送'"> · {{ r.delivery }}</span></small>
        </button>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.history {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 14px 10px 0;
  height: 100%;
  color: var(--sub);
  font-size: 13px;
}
.tools,
.entry strong {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tools {
  padding-left: 6px;
  margin-bottom: 8px;
}
.tools h2 {
  color: var(--ink);
}
.tools button {
  width: auto;
  margin-left: auto;
  padding: 0 7px;
  font-size: 12px;
}
.filters {
  display: grid;
  width: 136px;
  padding: 4px;
}
.filters button {
  width: 100%;
  justify-content: flex-start;
}
.filters button[aria-pressed='true'],
.active,
.entry[aria-current] {
  background: var(--accent);
  color: var(--blue);
}
.search {
  display: flex;
  align-items: center;
  position: relative;
  margin: 0 3px 5px;
}
.search svg {
  position: absolute;
  left: 9px;
  pointer-events: none;
}
.search input {
  padding-left: 29px;
  width: 100%;
  font-size: 13px;
}
.results {
  overflow: auto;
  scrollbar-width: thin;
  padding: 3px 3px 14px;
}
.year {
  font-size: 12px;
  padding: 10px 6px 6px;
}
.entry {
  width: 100%;
  display: block;
  text-align: left;
  border: none;
  box-shadow: none;
  background: transparent;
  color: var(--ink);
  height: auto;
  white-space: normal;
  padding: 9px;
  border-radius: var(--radius-sm);
  margin: 2px 0;
}
.entry:not([aria-current]):hover {
  background: var(--soft);
}
.entry strong {
  font-weight: 550;
  justify-content: space-between;
  font-size: 13px;
  flex-wrap: wrap;
  gap: 3px;
}
.entry small {
  display: block;
  font-size: 12px;
  color: var(--sub);
  margin-top: 4px;
}
.none {
  text-align: center;
  padding-top: 22px;
  display: grid;
  justify-items: center;
}
:root[data-density='compact'] .entry {
  padding-block: 5px;
}
</style>
