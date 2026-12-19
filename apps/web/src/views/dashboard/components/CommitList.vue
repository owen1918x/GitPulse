<script setup lang="ts">
import type { GroupedRow, ProjectGroup, Row } from '@gitpulse/shared';
import { ChevronDown, ChevronLeft, ChevronRight, GitBranch, GitCommitHorizontal, LoaderCircle, Search, X } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { useApp } from '@/client';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  SelectField,
} from '@/components/ui';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';
import CompactActivity from './CompactActivity.vue';

const { analysis, expanded, detailsPending, detailCount, detailError: error, drill, back, retry, detailStats: stats, search, offset, pick, key, name, clock, list, dated, singleDay, dayView: day, grouped, projectFocus, pageSize, sorting } = useStatistics();
const byLines = [{ label: '新增行数 ↓', value: 'add' }, { label: '删除行数 ↓', value: 'del' }, { label: '总变更行数 ↓', value: 'total' }] as const;
const sortOptions = computed(() => dated.value
  ? [{ label: '按项目分组', value: '' }, { label: '按提交时间', value: 'time' }, ...byLines] as const
  : [{ label: '按提交时间', value: '' }, ...byLines] as const);

const { state, filter, post, save, notify } = useApp();

// Groups fold only when several are shown and at least a few rows would be hidden.
const FOLD_ABOVE = 12;
const FOLDED = 10;
const unfolded = ref(new Set<string>());
type Item
  = | { kind: 'head', group: ProjectGroup }
    | { kind: 'row', row: GroupedRow }
    | { kind: 'more', group: ProjectGroup, hidden: number };
const items = computed<Item[]>(() => {
  if (!dated.value)
    return stats.value.rows.map(row => ({ kind: 'row', row: { ...row, alsoIn: [] } }));
  if (!grouped.value)
    return day.value.rows.filter(row => !projectFocus.value || row.pid === projectFocus.value).map(row => ({ kind: 'row', row }));
  const groups = day.value.groups.filter(g => !projectFocus.value || g.pid === projectFocus.value);
  return groups.flatMap((group) => {
    const fold = groups.length > 1 && group.rows.length > FOLD_ABOVE && !unfolded.value.has(group.pid);
    const rows = fold ? group.rows.slice(0, FOLDED) : group.rows;
    return [
      { kind: 'head', group },
      ...rows.map(row => ({ kind: 'row', row }) as Item),
      ...(fold ? [{ kind: 'more', group, hidden: group.rows.length - FOLDED } as Item] : []),
    ];
  });
});
// A focused project stays selectable on days it has no commits, so following it across days keeps working.
const chips = computed(() => {
  const { groups } = day.value;
  return projectFocus.value && !groups.some(g => g.pid === projectFocus.value) ? [...groups, { pid: projectFocus.value, rows: [] }] : groups;
});
watch(drill, () => {
  unfolded.value = new Set();
});
async function unfold(pid: string, event: Event) {
  const last = (event.currentTarget as HTMLElement).previousElementSibling;
  unfolded.value = new Set([...unfolded.value, pid]);
  await nextTick();
  (last?.nextElementSibling as HTMLElement | null)?.focus();
}
function span(group: ProjectGroup) {
  const at = (row: GroupedRow) => `${singleDay.value ? '' : `${row.date.slice(5)} `}${clock.value.format(row.ts * 1000)}`;
  const [first, last] = [group.first, group.last].map(at);
  return first === last ? first : `${first}–${last}`;
}

const detail = ref<Row>();
const source = ref('');
const loading = ref(false);
let opener: HTMLElement | null;
function restoreFocus(event: Event) {
  if (!opener?.isConnected)
    return;
  event.preventDefault();
  opener.focus({ preventScroll: true });
}
function move(event: KeyboardEvent, direction: number) {
  let next = event.currentTarget as Element | null;
  do next = direction === 1 ? next!.nextElementSibling : next!.previousElementSibling;
  while (next && !next.matches('.commit'));
  if (next instanceof HTMLElement)
    next.focus();
}
function clearDetails() {
  if (drill.value?.dimension) {
    back();
    return;
  }
  search.value = pick.value = key.value = '';
  list.value?.focus();
}
function inspect(row: Row) {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  loading.value = false;
  detail.value = row;
  source.value = '';
}
async function loadDiff() {
  const row = detail.value;
  if (!row || loading.value)
    return;
  loading.value = true;
  try {
    const result = await post<{ text: string }>('/inspect', { id: row.source, hash: row.hash });
    if (detail.value === row)
      source.value = result.text || '没有文本差异';
  }
  finally {
    if (detail.value === row)
      loading.value = false;
  }
}
async function keep(hash: string) {
  state.config.keep = [...state.config.keep, hash];
  await save();
  detail.value = undefined;
  notify('已恢复该提交');
}
</script>

<template>
  <section class="split full">
    <div ref="list" class="commits" :class="{ grouped }" :tabindex="drill || analysis ? -1 : undefined" :role="analysis ? 'region' : undefined" :aria-label="analysis ? '提交明细' : undefined">
      <div v-if="drill || analysis || expanded" class="toolbar" :class="{ 'drill-bar': drill }">
        <h2 v-if="!dated" class="grow">
          提交明细 <small v-if="analysis" class="muted">{{ detailCount }}</small>
        </h2>
        <div v-else-if="chips.length > 1" class="project-switch grow" role="group" aria-label="按项目查看">
          <button type="button" :aria-pressed="!projectFocus" @click="projectFocus = ''">
            全部<small>{{ day.rows.length }}</small>
          </button>
          <button v-for="g in chips" :key="g.pid" type="button" :aria-pressed="projectFocus === g.pid" :title="name(g.pid)" @click="projectFocus = projectFocus === g.pid ? '' : g.pid">
            <span class="ellipsis">{{ name(g.pid) }}</span><small>{{ g.rows.length }}</small>
          </button>
        </div>
        <span v-else class="grow" />
        <Button v-if="pick" class="picked" variant="outline" :title="key" @click="drill ? back() : (pick = key = '')">
          <span class="ellipsis">{{ pick }} · {{ key }}</span><X />
        </Button>
        <label class="search"><Search :size="15" /><Input v-model="search" type="search" aria-label="搜索提交、作者、文件" placeholder="搜索提交、作者、文件" @keydown.esc="search = ''" /></label>
        <SelectField v-if="drill && !drill.excluded && !drill.active" aria-label="明细排序与筛选" :model-value="sorting || ''" :options="sortOptions" @update:model-value="v => sorting = v || undefined" />
      </div>
      <div v-if="detailsPending || !stats.rows.length" class="empty result-state" role="status">
        <template v-if="detailsPending">
          <LoaderCircle class="spin" :size="16" />正在读取提交…
        </template>
        <template v-else-if="error">
          未能读取提交
          <Button variant="link" @click="retry">
            重新查询
          </Button>
        </template>
        <template v-else-if="!state.projects.some(project => project.enabled)">
          添加或启用项目后可查看提交
          <RouterLink v-if="state.config.onboard" to="/projects">管理项目</RouterLink>
        </template>
        <template v-else-if="!filter.from || !filter.to || filter.from > filter.to">
          请选择有效的日期范围
        </template>
        <template v-else-if="stats.status === '不可用'">
          当前范围的提交数据不可用
        </template>
        <template v-else>
          <GitBranch :size="16" />{{ search || pick ? '暂无匹配的提交' : '当前范围内没有提交' }}
          <Button v-if="search || pick" variant="link" @click="clearDetails">
            清除明细筛选
          </Button>
          <Button v-else-if="offset" variant="link" @click="offset = 0">
            返回第一页
          </Button>
        </template>
      </div>
      <CompactActivity v-else-if="!analysis && !drill" @inspect="inspect" /><template v-else>
        <div class="commit-labels" aria-hidden="true">
          <span>作者时间</span><span /><span>提交说明</span><span v-if="!grouped">项目</span><span>作者</span><span>哈希</span><span>新增</span><span>删除</span><span />
        </div>
        <p v-if="!items.length && projectFocus" class="empty result-state">
          {{ name(projectFocus) }} 在这{{ singleDay ? '天' : '段时间' }}没有提交
          <Button variant="link" @click="projectFocus = ''">
            查看全部项目
          </Button>
        </p>
        <template v-for="item in items" :key="item.kind === 'row' ? item.row.hash + item.row.pid : `${item.kind}:${item.group.pid}`">
          <div v-if="item.kind === 'head'" class="group-head">
            <strong class="ellipsis">{{ name(item.group.pid) }}</strong>
            <small>{{ item.group.rows.length }} 次提交 · {{ span(item.group) }}</small>
            <span class="grow" />
            <span class="link">+{{ item.group.add.toLocaleString() }}</span><span class="danger">−{{ item.group.del.toLocaleString() }}</span>
          </div>
          <button v-else-if="item.kind === 'more'" type="button" class="more" @click="unfold(item.group.pid, $event)">
            <ChevronDown :size="14" />展开 {{ name(item.group.pid) }} 其余 {{ item.hidden }} 条
          </button>
          <button
            v-else
            class="commit"
            :title="[item.row.subject, name(item.row.pid), ...item.row.alsoIn.map(name), item.row.person, item.row.date, item.row.hash].join(' · ')"
            @keydown.up.prevent="move($event, -1)"
            @keydown.down.prevent="move($event, 1)"
            @click="inspect(item.row)"
          >
            <time>{{ singleDay ? '' : `${item.row.date.slice(5)} ` }}{{ clock.format(item.row.ts * 1000) }}</time><GitCommitHorizontal />
            <span class="subject"><span class="ellipsis">{{ item.row.subject }}</span><small v-if="item.row.alsoIn.length" class="also">也在 {{ item.row.alsoIn.map(name).join('、') }}</small></span>
            <small v-if="!grouped" class="ellipsis">{{ name(item.row.pid) }}</small><small class="ellipsis">{{
              item.row.person
            }}</small><code>{{ item.row.hash.slice(0, 7) }}</code>
            <small v-if="item.row.reason" class="reason ellipsis">{{ item.row.reason }}</small><template v-else>
              <span class="link">+{{ item.row.add }}</span><span class="danger">−{{ item.row.del }}</span>
            </template>
            <ChevronRight />
          </button>
        </template>
      </template>
      <nav v-if="!detailsPending && stats.rows.length && stats.total > pageSize" class="pager" aria-label="提交分页">
        <span v-if="grouped">每页 {{ pageSize }} 条，项目分组和各项目条数只含本页 ·</span>
        <span>{{ offset + 1 }} – {{ offset + stats.rows.length }} / {{ stats.total }}</span>
        <Button variant="outline" size="sm" aria-label="上一页" title="上一页" :disabled="!offset" @click="offset -= pageSize">
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="sm" aria-label="下一页" title="下一页" :disabled="offset + pageSize >= stats.total" @click="offset += pageSize">
          <ChevronRight />
        </Button>
      </nav>
    </div>
  </section>
  <Dialog
    :open="!!detail"
    @update:open="
      open => {
        if (!open) detail = undefined;
      }
    "
  >
    <DialogContent v-if="detail" class="commit-dialog" @close-auto-focus="restoreFocus">
      <DialogTitle>{{ detail.subject }}</DialogTitle>
      <DialogDescription class="metadata">
        {{ detail.person }} · {{ detail.date }} · {{ name(detail.pid) }}
      </DialogDescription>
      <div class="commit-body">
        <div class="hashline">
          <GitCommitHorizontal :size="16" />
          <code>{{ detail.hash }}</code>
        </div>
        <p v-if="detail.reason" class="muted">
          {{ detail.reason }}
          <RouterLink v-for="i in detail.matchedRules" :key="i" class="rule-link" :to="{ path: '/settings', query: { tab: '统计规则', rule: String(i) } }">
            定位规则 {{ i + 1 }} · {{ state.config.rules[i]?.name }}
          </RouterLink>
          <RouterLink class="rule-link" :to="{ path: '/settings', query: { tab: '统计规则', project: state.config.overrides[detail.pid] ? detail.pid : undefined } }">
            {{ state.config.overrides[detail.pid] ? '查看项目统计规则' : '查看统计规则' }}
          </RouterLink>
        </p>
        <div v-if="detail.duplicate" class="warning">
          疑似重复 {{ detail.duplicate }}
          <Button v-if="detail.reason.includes('疑似重复')" variant="outline" @click="keep(detail.hash)">
            恢复计入
          </Button>
        </div>
        <h3>变更文件 <small>{{ detail.files.length }}</small></h3>
        <div v-for="f in detail.files" :key="f.path" class="file-row">
          <code>{{ f.path }}</code>
          <small v-if="f.binary">二进制</small>
          <template v-else>
            <span class="added">+{{ f.add }}</span>
            <span class="danger">−{{ f.del }}</span>
          </template>
        </div>
        <pre v-if="source" tabindex="0">{{ source }}</pre>
      </div>
      <div class="commit-footer">
        <small>按 Esc 返回列表</small>
        <Button variant="outline" :disabled="loading" @click="loadDiff">
          {{ loading ? '正在读取差异…' : '从本地读取代码差异' }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.rule-link {
  display: block;
  margin-top: 4px;
  color: var(--blue);
  overflow-wrap: anywhere;
}
.result-state {
  min-height: 126px;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 7px;
}
.result-state a {
  color: var(--blue);
}

:global(.dialog.commit-dialog) {
  width: min(660px, calc(100vw - 32px));
  padding: 0;
  gap: 0;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  overflow: hidden;
}
.commit-dialog > h2 {
  padding: 20px 56px 0 var(--dialog-inset);
  max-height: 24vh;
  overflow: auto;
}
.commit-dialog > .metadata {
  margin: 5px 0 0;
  padding: 0 var(--dialog-inset) 16px;
  max-height: 14vh;
  overflow: auto;
}
.commit-body {
  border-top: 1px solid var(--line);
  padding: 17px var(--dialog-inset);
  overflow: auto;
  overflow-wrap: anywhere;
}
.hashline,
.file-row,
.commit-footer {
  display: flex;
  align-items: center;
  gap: 12px;
}
.hashline {
  color: var(--sub);
  font-size: 12px;
  user-select: all;
}
.commit-body h3 {
  font-size: 13px;
  margin: 20px 0 6px;
}
.commit-body h3 small {
  margin-left: 6px;
}
.file-row {
  padding: 8px 0;
  border-top: 1px solid var(--line);
  font:
    13px Consolas,
    monospace;
}
.file-row code {
  flex: 1;
  min-width: 0;
}
.added {
  color: var(--green);
}
.commit-footer {
  background: var(--side);
  border-top: 1px solid var(--line);
  padding: 13px var(--dialog-inset);
  justify-content: space-between;
  flex-wrap: wrap;
}
.commits > .toolbar {
  margin-block: 12px;
}
.pager {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--sub);
  font-variant-numeric: tabular-nums;
}
.pager span {
  margin-right: 6px;
}
.pager button {
  width: 28px;
  padding: 0 !important;
}
.pager svg {
  width: 14px;
}
.commit time,
.commit .link,
.commit .danger {
  font:
    12px Consolas,
    monospace;
}
.commit time {
  color: var(--sub);
}
.commit .link {
  color: var(--green);
}
.commit .danger {
  color: var(--red);
}
.commit:hover {
  background: var(--side);
}
.commit svg {
  width: 14px;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
}
.search svg {
  position: absolute;
  left: 11px;
  color: var(--muted);
}
.search input {
  padding-left: 34px;
}
.commits {
  scroll-margin-top: 12px;
  min-width: 0;
}
.commits h2 small {
  font-size: 12px;
  font-weight: 400;
}
.picked,
.search {
  max-width: 100%;
}
.search input {
  width: 230px;
  max-width: 100%;
}
.search svg {
  pointer-events: none;
}
.commit-labels,
.commit {
  display: grid;
  grid-template-columns: 82px 14px minmax(0, 1fr) 15% 10% 54px 48px 48px 14px;
  gap: 7px;
  align-items: center;
  padding: 7px 6px;
}
.commit-labels {
  background: var(--side);
  color: var(--sub);
  font-size: 12px;
  border-radius: 6px 6px 0 0;
}
.commit-labels span:nth-child(n + 7) {
  text-align: right;
}
.commit .link,
.commit .danger {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.commit {
  width: 100%;
  min-height: 36px;
  font-size: 13px;
  justify-content: start;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  text-align: left;
  background: transparent;
}
.commit :is(.link, .danger) {
  text-align: right;
  padding: 0;
}
.commit code {
  font-size: 12px;
  color: var(--sub);
}
.commit .reason {
  grid-column: span 2;
}
.grouped :is(.commit-labels, .commit) {
  grid-template-columns: 82px 14px minmax(0, 1fr) 10% 54px 48px 48px 14px;
}
.grouped .commit-labels span:nth-child(6) {
  text-align: right;
}
.subject {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.subject .also {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--sub);
  background: var(--hover);
  border-radius: 4px;
  padding: 0 5px;
}
.group-head {
  position: sticky;
  top: calc(-1 * var(--page-y, 0px));
  z-index: 1;
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 14px 6px 6px;
  background: var(--paper);
  border-bottom: 1px solid var(--line);
  font-variant-numeric: tabular-nums;
}
.group-head strong {
  font-size: 13px;
  min-width: 0;
}
.group-head small {
  color: var(--sub);
  font-size: 12px;
  white-space: nowrap;
}
.group-head :is(.link, .danger) {
  width: 48px;
  text-align: right;
  font:
    12px Consolas,
    monospace;
}
.group-head .link {
  color: var(--green);
}
.group-head .danger {
  color: var(--red);
  margin-right: 21px;
}
.more {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 8px 6px;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
  color: var(--blue);
  font-size: 12px;
  justify-content: flex-start;
}
.more:hover {
  background: var(--side);
}
.commits > .drill-bar {
  margin-top: 0;
  align-items: flex-start;
}
.project-switch {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  padding-block: 2px;
}
.project-switch button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 240px;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--paper);
  color: var(--ink);
  font-size: 12px;
}
.project-switch button:hover {
  background: var(--soft);
}
.project-switch button[aria-pressed='true'] {
  border-color: var(--blue);
  background: var(--accent);
  color: var(--blue);
}
.project-switch small {
  color: var(--sub);
  font-variant-numeric: tabular-nums;
}
html[data-density='compact'] .commit {
  min-height: 32px;
  padding-block: 4px;
}
.commits {
  container-type: inline-size;
}
@container (max-width:680px) {
  .commit-labels,
  .commit {
    grid-template-columns: 82px 14px minmax(0, 1fr) 48px 48px 14px;
  }
  .commit :is(code, small:not(.reason, .also)),
  .commit-labels span:nth-child(n + 4):nth-child(-n + 6) {
    display: none;
  }
  .grouped :is(.commit-labels, .commit) {
    grid-template-columns: 82px 14px minmax(0, 1fr) 48px 48px 14px;
  }
  .grouped .commit-labels span:nth-child(6) {
    display: block;
  }
}
@container (max-width:400px) {
  .commit-labels,
  .commit {
    grid-template-columns: 82px minmax(0, 1fr) 44px 44px;
    gap: 4px;
  }
  .grouped :is(.commit-labels, .commit) {
    grid-template-columns: 82px minmax(0, 1fr) 44px 44px;
  }
  .group-head .danger {
    margin-right: 0;
  }
  .commit svg,
  .commit-labels span:empty {
    display: none;
  }
}
.commit > svg {
  color: var(--muted);
}
</style>
