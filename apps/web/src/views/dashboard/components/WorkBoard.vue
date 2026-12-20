<script setup lang="ts">
import type { WorkAction, WorkFact, WorkItem, WorkView } from '@gitpulse/shared';
import { matchesWorkFact, workPlanLimit, workSearchTerms } from '@gitpulse/shared';
import {
  Check,
  ChevronRight,
  GitCommitHorizontal,
  Layers,
  NotebookPen,
  Pin,
  Plus,
  Search,
  Undo2,
  X,
} from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { revision, useApp } from '@/client';
import LiveMarkdownEditor from '@/components/editor/LiveMarkdownEditor.vue';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  SegmentedControl,
  SelectField,
} from '@/components/ui';
import { noteProjects } from '@/views/notes/noteOptions';
import { useStatistics } from '../composables/useStatistics';
import CommitList from './CommitList.vue';
import QuickFilters from './QuickFilters.vue';
import WorkAssistant from './WorkAssistant.vue';
import WorkMerge from './WorkMerge.vue';
import WorkRecall from './WorkRecall.vue';

const { state, filter, notify, post, refresh } = useApp();
const { today, name, showDetail, known, metrics } = useStatistics();
const board = ref<WorkView>();
const mode = defineModel<string>({ required: true });
const searching = ref(false);
const query = ref('');
const field = ref<HTMLInputElement>();
const open = ref('');
type PinMode = 'recent' | 'all' | 'quiet' | 'earlier' | 'folded';
const pinMode = ref<PinMode>('recent');
const allSuggestions = ref(false);
const pageSize = 60;
const limit = ref(pageSize);
const container = ref<HTMLElement>();
const busy = ref(false);
const error = ref('');
const current = computed(() => filter.from === today.value);
const writable = computed(() => board.value?.editable);
const hasProjects = computed(() => state.projects.some(p => p.enabled));
const modes = [
  { label: '按事项', value: 'items' },
  { label: '时间线', value: 'timeline' },
  { label: '提交动态', value: 'commits' },
];
const range = computed(() =>
  JSON.stringify([filter, state.config.meId, state.config.me, today.value]),
);
const form = ref<{ type: 'rename' | 'pin' | 'note' | 'merge', item: WorkItem, version: string }>();
const stale = computed(() => !!form.value && form.value.version !== board.value?.version);
const text = ref('');
const targets = ref<string[]>([]);
const mergeForm = ref<InstanceType<typeof WorkMerge>>();
const pid = ref('');
let sequence = 0;
async function load() {
  const turn = ++sequence;
  error.value = '';
  try {
    const result = await post<WorkView>('/work/list', filter);
    if (turn === sequence)
      board.value = result;
  }
  catch (e) {
    if (turn === sequence) {
      board.value = undefined;
      error.value = String(e);
    }
  }
}
watch(
  range,
  () => {
    board.value = undefined;
    if (form.value?.type === 'merge')
      form.value = undefined;
    open.value = '';
    closeSearch();
    limit.value = pageSize;
    allSuggestions.value = false;
    pinMode.value = 'recent';
    void load();
  },
  { immediate: true },
);
watch(revision, () => {
  if (!form.value && !busy.value)
    void load();
});
const items = computed(() => board.value?.items ?? []);
const eligibleForMerge = (item: WorkItem) => !item.finished && !item.incomplete;
const mergeable = computed(() => items.value.filter(eligibleForMerge));
function canMerge(item: WorkItem) {
  return writable.value && eligibleForMerge(item) && mergeable.value.length > 1;
}
const suggestions = computed(() => {
  const byId = new Map(items.value.map(i => [i.id, i]));
  return (board.value?.suggestions ?? []).map((s) => {
    const item = byId.get(s.id)!;
    const first = item.facts[0];
    return {
      ...s,
      prior: first.date < filter.from ? item : undefined,
      sources: [first, byId.get(s.other)!.facts[0]],
    };
  });
});
const pins = computed(() => (current.value ? items.value.filter(t => t.pinned) : []));
const facts = (item: WorkItem) => item.facts.filter(f => f.date === filter.from);
const background = (item: WorkItem) => item.facts.find(f => f.date < filter.from);
const pinGroups = computed(() => ({
  recent: pins.value.filter(item => !item.earlier).slice(0, 3),
  all: pins.value,
  quiet: pins.value.filter(item => !facts(item).length),
  earlier: pins.value.filter(item => item.earlier),
  folded: [],
}));
const visible = computed(() => pinGroups.value[pinMode.value]);
function isResume(index: number) {
  return index < visible.value.length;
}
function togglePinSection() {
  if (visible.value.length)
    pinMode.value = 'folded';
  else
    pinMode.value = pinGroups.value.recent.length ? 'recent' : 'earlier';
}
function togglePins(mode: 'quiet' | 'earlier' | 'all') {
  pinMode.value = pinMode.value === mode ? 'recent' : mode;
}
watch(pinGroups, (groups) => {
  if (!groups.all.length || (pinMode.value !== 'folded' && !visible.value.length))
    pinMode.value = 'recent';
});
const list = computed(() => {
  const shown = new Set(visible.value);
  return [...visible.value, ...items.value.filter(i => !shown.has(i) && facts(i).length)];
});
const timeline = computed(() =>
  items.value
    .flatMap(item => facts(item).map(f => ({ f, item })))
    .sort((a, b) => b.f.time.localeCompare(a.f.time)),
);
const searchLimit = ref(pageSize);
const terms = computed(() => workSearchTerms(query.value));
const showSources = computed(() => mode.value === 'timeline' || terms.value.length > 0);
const sourceLimit = computed(() => terms.value.length ? searchLimit.value : limit.value);
const matches = computed(() => {
  if (!terms.value.length)
    return timeline.value;
  return timeline.value.filter(({ f, item }) => matchesWorkFact(item, f, terms.value, origin(f)));
});
async function toggleSearch() {
  if (searching.value) {
    closeSearch();
    await nextTick();
    container.value?.querySelector<HTMLButtonElement>('.find-progress')?.focus();
    return;
  }
  searching.value = true;
  await nextTick();
  field.value?.focus();
}
function closeSearch() {
  searching.value = false;
  query.value = '';
}
watch(mode, closeSearch, { flush: 'sync' });
watch(query, () => {
  searchLimit.value = pageSize;
}, { flush: 'sync' });
async function loadMore() {
  const activeLimit = terms.value.length ? searchLimit : limit;
  const index = activeLimit.value;
  activeLimit.value += pageSize;
  await nextTick();
  const selector = showSources.value ? '.timeline-row .view-item' : '.itemHead';
  container.value?.querySelectorAll<HTMLButtonElement>(selector)[index]?.focus();
}
async function reveal(item: WorkItem) {
  closeSearch();
  mode.value = 'items';
  open.value = item.id;
  limit.value = Math.max(limit.value, list.value.indexOf(item) + 1);
  await nextTick();
  const button = container.value?.querySelector<HTMLButtonElement>('.itemHead[aria-expanded="true"]');
  button?.focus({ preventScroll: true });
  button?.scrollIntoView({ block: 'center' });
}
function context(item: WorkItem) {
  const first = item.facts[0];
  const names = [...new Set(item.facts.map(f => f.pid ? name(f.pid) : '工作记录'))];
  const time = first.date !== filter.from ? `${first.date} ${first.time}` : current.value && item.pinned ? `今天 ${first.time}` : first.time;
  return [names.length > 1 ? `${names[0]} 等 ${names.length} 处` : names[0], time, first.hash.slice(0, 7)].filter(Boolean).join(' · ');
}
const projects = computed(() => noteProjects(state.projects.filter(p => p.enabled)));
const labels = { rename: '修改事项名称', pin: '下次继续', note: '补充进展', merge: '合并事项' };
function edit(type: keyof typeof labels, item: WorkItem) {
  if (!board.value)
    return;
  form.value = { type, item, version: board.value.version };
  text.value = type === 'rename' ? item.title : type === 'pin' ? item.plan : '';
  targets.value = [];
  const ids = [...new Set(item.facts.map(f => f.pid))];
  pid.value = ids.length === 1 ? ids[0] : '';
}
async function change(action: WorkAction) {
  if (!board.value || busy.value)
    return;
  busy.value = true;
  const scope = range.value;
  const renamed = action.type === 'rename' ? form.value?.item.facts[0].key : undefined;
  let saved = false;
  try {
    await post('/work/change', {
      filter,
      version: form.value?.version ?? board.value.version,
      action,
    });
    if (scope !== range.value)
      return;
    saved = true;
    if (action.type === 'pin')
      pinMode.value = 'recent';
    form.value = undefined;
    notify(
      action.type === 'undo'
        ? '已撤销上次整理'
        : action.type === 'note'
          ? '已保存工作记录'
          : action.type === 'reject'
            ? '不再建议关联这两条来源'
            : action.type === 'resetRanking'
              ? '已清除排序偏好，保留人工整理'
              : '已更新工作事项',
    );
    if (action.type === 'note')
      await refresh();
  }
  catch (e) {
    notify(String(e), 'error');
  }
  finally {
    busy.value = false;
    if (scope === range.value) {
      await load();
      if (saved && renamed && scope === range.value) {
        const item = list.value.find(i => i.facts.some(f => f.key === renamed));
        if (item)
          await reveal(item);
      }
    }
  }
}
function submit() {
  if (!form.value || stale.value)
    return;
  const { type, item } = form.value;
  const id = item.id;
  if (type === 'pin')
    return change({ type, id, plan: text.value });
  if (type === 'merge' && mergeForm.value?.canSave)
    return change({ type, id, other: targets.value, title: text.value.trim() || mergeForm.value.selectedTitle || undefined });
  if (!text.value.trim())
    return;
  if (type === 'rename')
    return change({ type, id, title: text.value });
  if (type === 'note')
    return change({ type, id, text: text.value, pid: pid.value });
}
function origin(f: WorkFact) {
  return [f.pid ? name(f.pid) : '', f.hash ? f.hash.slice(0, 8) : '工作记录']
    .filter(Boolean)
    .join(' · ');
}
function cancel() {
  if (!busy.value) {
    form.value = undefined;
    void load();
  }
}
</script>

<template>
  <section ref="container" class="board">
    <div class="toolbar summary">
      <Button v-if="hasProjects" variant="ghost" @click="showDetail({ title: '提交明细' })">
        {{ known ? metrics.count : '—' }} 次提交
      </Button><small>{{ board ? timeline.filter(x => !x.f.hash).length : '—' }} 条记录</small><span class="grow" /><QuickFilters v-if="hasProjects" />
    </div>
    <div class="toolbar sections">
      <SegmentedControl v-model="mode" :options="modes" aria-label="工作台视图" />
      <span class="grow" />
      <Button
        v-if="board && mode !== 'commits' && timeline.length"
        variant="ghost"
        uniform
        class="find-progress"
        aria-label="搜索当日进展"
        title="搜索当日进展"
        :aria-expanded="searching"
        @click="toggleSearch"
      >
        <Search />
      </Button>
      <WorkAssistant v-if="board?.editable && mode === 'items' && !terms.length && state.config.provider" :version="board.version" @applied="load" />
      <Button
        v-if="board?.canUndo"
        variant="ghost"
        :disabled="busy"
        @click="change({ type: 'undo' })"
      >
        <Undo2 />撤销整理
      </Button>
    </div>
    <div v-if="searching && board" class="toolbar search">
      <input ref="field" v-model="query" type="search" class="grow" aria-label="当日进展关键词" placeholder="搜索事项名、项目、当日原文或提交编号" @keydown.esc.stop="!$event.isComposing && toggleSearch()">
      <small role="status">{{ matches.length }} 条匹配</small>
      <Button variant="ghost" uniform aria-label="关闭当日搜索" @click="toggleSearch">
        <X />
      </Button>
    </div>
    <CommitList v-if="mode === 'commits'" />
    <div v-else-if="error" class="toolbar sections">
      <span class="danger copy" role="alert">{{ error }}</span><Button variant="outline" @click="load">
        重试
      </Button>
    </div>
    <p v-else-if="!board">
      正在整理工作…
    </p>
    <template v-else-if="showSources">
      <div v-for="{ f, item } in matches.slice(0, sourceLimit)" :key="f.key" class="fact timeline-row">
        <time>{{ f.time }}</time><GitCommitHorizontal v-if="f.hash" /><NotebookPen v-else />
        <div class="grow">
          <div class="copy">
            {{ f.text }}
          </div>
          <small>{{ f.text.includes(item.title) ? '' : `${item.title} · ` }}{{ origin(f) }}</small>
        </div>
        <RouterLink v-if="!f.hash" :to="{ path: '/notes', query: { edit: f.key.slice(2) } }">编辑</RouterLink>
        <Button
          v-if="item.facts.length === 1 && canMerge(item)"
          variant="ghost"
          :disabled="busy"
          @click="edit('merge', item)"
        >
          合并
        </Button>
        <Button
          class="view-item"
          variant="ghost"
          @click="reveal(item)"
        >
          查看事项
        </Button>
      </div>
      <Button v-if="matches.length > sourceLimit" variant="link" @click="loadMore">
        加载更多进展（剩余 {{ matches.length - sourceLimit }} 条）
      </Button>
      <p v-if="!matches.length">
        {{ terms.length ? '没有匹配的当日进展。' : '当日暂无进展。' }}
      </p>
    </template>
    <template v-else>
      <div v-if="pins.length" class="toolbar sections">
        <Button variant="ghost" :aria-expanded="!!visible.length" @click="togglePinSection">
          <Pin />下次继续 · {{ pins.length }}
        </Button>
        <small class="muted">今日有进展 {{ pins.length - pinGroups.quiet.length }} 项</small>
        <Button
          size="sm"
          :variant="pinMode === 'quiet' ? 'soft' : 'ghost'"
          :aria-pressed="pinMode === 'quiet'"
          :disabled="!pinGroups.quiet.length"
          @click="togglePins('quiet')"
        >
          今日暂无进展 {{ pinGroups.quiet.length }} 项
        </Button>
        <Button
          v-if="pinGroups.earlier.length"
          size="sm"
          :variant="pinMode === 'earlier' ? 'soft' : 'ghost'"
          :aria-pressed="pinMode === 'earlier'"
          @click="togglePins('earlier')"
        >
          更早的接续 {{ pinGroups.earlier.length }} 项
        </Button>
        <Button
          v-if="pinMode === 'all' || (pinGroups.recent.length && pins.length > pinGroups.recent.length)"
          variant="link"
          @click="togglePins('all')"
        >
          {{ pinMode === 'all' ? '返回默认接续' : '展开全部接续' }}
        </Button>
      </div>
      <WorkRecall
        v-if="current && writable && board.lastFact"
        :key="board.lastFact.date"
        :items="items"
        :last="board.lastFact"
        :today="filter.from"
        :pinned="!!pins.length"
        :busy="busy"
        :origin="origin"
        @note="edit('note', $event)"
        @pin="change({ type: 'pin', id: $event.id, plan: '' })"
      />
      <details v-if="suggestions.length" class="suggestions">
        <summary>可能相关的进展<span v-if="suggestions.some(s => s.prior)"> · 有跨日接续</span></summary>
        <section v-for="s in allSuggestions ? suggestions : suggestions.slice(0, 3)" :key="JSON.stringify([s.id, s.other])" class="entry">
          <strong v-if="s.prior">接续「{{ s.prior.title }}」</strong>
          <small>{{ s.reason }}</small>
          <div v-for="source in s.sources" :key="source.key" class="copy">
            {{ source.text }}
            <small>{{ source.date === filter.from ? '今天' : source.date }} {{ source.time }} · {{ origin(source) }}</small>
          </div>
          <details v-if="s.prior && s.prior.facts.length > 1">
            <summary>查看该事项其余 {{ s.prior.facts.length - 1 }} 条历史来源</summary>
            <p v-for="f in s.prior.facts.slice(1)" :key="f.key" class="copy">
              {{ f.text }}
              <small>{{ f.date }} {{ f.time }} · {{ origin(f) }}</small>
            </p>
          </details>
          <div class="toolbar actions">
            <Button variant="outline" :disabled="busy" @click="change({ type: 'accept', id: s.id, other: s.other })">
              {{ s.prior ? '接续到此事项' : '合并这两条' }}
            </Button>
            <Button variant="ghost" :disabled="busy" @click="change({ type: 'reject', id: s.id, other: s.other })">
              不相关
            </Button>
          </div>
        </section>
        <Button v-if="suggestions.length > 3" variant="link" @click="allSuggestions = !allSuggestions">
          {{ allSuggestions ? '收起更多建议' : '查看其余建议' }}
        </Button>
      </details>
      <template v-for="(item, index) in list.slice(0, limit)" :key="item.id">
        <h2 v-if="index === visible.length" class="subhead">
          {{ visible.length ? '其他进展' : '当日工作' }}
        </h2>
        <section :class="isResume(index) ? 'resume' : 'entry'">
          <button
            class="itemHead"
            :aria-expanded="open === item.id"
            @click="open = open === item.id ? '' : item.id"
          >
            <Pin v-if="item.pinned" /><Check v-else-if="item.finished" /><Layers v-else />
            <span class="grow">
              <strong>{{ item.title }}</strong>
              <small class="source">{{ item.pinned && item.earlier ? '更早的接续 · ' : '' }}{{ context(item) }}</small>
            </span>
            <small>{{ item.finished ? '已完成 · ' : '' }}{{ facts(item).length }} 条当日来源</small><ChevronRight :class="{ rotate: open === item.id }" />
          </button>
          <template v-if="open !== item.id && (isResume(index) || (current && !item.pinned && background(item)))">
            <p v-if="background(item) && (facts(item).length || background(item)?.text !== item.title)" class="copy muted">
              {{ background(item)?.date }} · {{ background(item)?.text }}
            </p>
            <p v-if="facts(item).length && facts(item)[0].text !== item.title" class="copy">
              今天 · {{ facts(item)[0].text }}
            </p>
          </template>
          <p v-if="isResume(index) && item.plan" class="copy">
            <strong>下一步</strong> {{ item.plan }}
          </p>
          <div v-if="open === item.id">
            <small>{{ item.reason }} · 原始依据</small>
            <Button
              v-if="!writable && board.canReopen && item.finished"
              variant="outline"
              :disabled="busy"
              @click="change({ type: 'reopen', id: item.id })"
            >
              重新打开
            </Button>
            <div v-for="f in item.facts" :key="f.key" class="fact">
              <GitCommitHorizontal v-if="f.hash" /><NotebookPen v-else />
              <div class="grow">
                <div class="copy">
                  {{ f.text }}
                </div>
                <small>{{ f.date }} {{ f.time }} · {{ origin(f) }}</small>
              </div>
              <RouterLink v-if="!f.hash" :to="{ path: '/notes', query: { edit: f.key.slice(2) } }">编辑</RouterLink>
              <Button
                v-if="writable && !item.incomplete && item.facts.length > 1"
                variant="ghost"
                :disabled="busy"
                @click="change({ type: 'split', id: item.id, key: f.key })"
              >
                移出
              </Button>
            </div>
          </div>
          <p v-if="item.incomplete && (isResume(index) || open === item.id)" class="copy muted">
            部分来源不可见，恢复完整范围后可继续整理。
          </p>
          <div
            v-else-if="writable && (open === item.id || isResume(index))"
            class="toolbar actions"
            :inert="busy"
          >
            <Button
              v-if="item.pinned && item.earlier"
              variant="outline"
              @click="change({ type: 'pin', id: item.id, plan: item.plan })"
            >
              恢复接续
            </Button>
            <Button v-if="!item.finished" variant="outline" @click="edit('note', item)">
              <Plus />补进展
            </Button>
            <Button
              v-if="!item.finished"
              variant="ghost"
              @click="change({ type: 'complete', id: item.id })"
            >
              <Check />完成
            </Button>
            <Button v-else variant="ghost" @click="change({ type: 'reopen', id: item.id })">
              重新打开
            </Button>
            <Button
              v-if="!item.finished && !item.pinned"
              variant="ghost"
              @click="change({ type: 'pin', id: item.id, plan: '' })"
            >
              下次继续
            </Button>
            <template v-if="open === item.id">
              <Button v-if="item.pinned" variant="ghost" @click="edit('pin', item)">
                编辑下一步
              </Button>
              <Button
                v-if="item.pinned"
                variant="ghost"
                @click="change({ type: 'unpin', id: item.id })"
              >
                取消接续
              </Button>
              <Button variant="ghost" @click="edit('rename', item)">
                改名
              </Button>
              <Button
                v-if="canMerge(item)"
                variant="ghost"
                @click="edit('merge', item)"
              >
                合并
              </Button>
            </template>
            <Button v-else variant="ghost" @click="open = item.id">
              查看依据
            </Button>
          </div>
        </section>
      </template>
      <Button v-if="list.length > limit" variant="link" @click="loadMore">
        加载更多事项（剩余 {{ list.length - limit }} 项）
      </Button>
      <details v-if="writable && items.some(t => t.finished && !facts(t).length)">
        <summary>以往已完成的相关事项</summary>
        <div
          v-for="t in items.filter(t => t.finished && !facts(t).length)"
          :key="t.id"
          class="toolbar"
        >
          <span class="grow">{{ t.title }} · {{ t.facts[0].date }}</span><Button :disabled="busy" variant="outline" @click="change({ type: 'reopen', id: t.id })">
            重新打开
          </Button>
        </div>
      </details>
      <p v-if="!timeline.length" class="muted">
        当日暂无新增进展。排查、评审或联调都可以记录。
      </p>
      <Button v-if="board.hasRanking" variant="link" :disabled="busy" title="保留已合并、拆分和拒绝的决定" @click="change({ type: 'resetRanking' })">
        清除关联建议排序偏好
      </Button>
      <small v-if="!writable">在本人今日全部项目视图中可整理事项。</small>
    </template>
    <Dialog
      :open="!!form"
      @update:open="
        v => {
          if (!v) cancel();
        }
      "
    >
      <DialogContent v-if="form" class="work-form" :class="{ merging: form.type === 'merge' }">
        <DialogTitle>{{ labels[form.type] }}</DialogTitle>
        <p v-if="stale" class="danger">
          日期或来源已变化。请复制草稿后关闭，再按最新范围保存。
        </p>
        <DialogDescription>
          {{ form.item.title }}
        </DialogDescription>
        <LiveMarkdownEditor
          v-if="form.type === 'note'"
          v-model="text"
          preset="compact"
          aria-label="进展内容"
          :read-only="busy"
          :max-length="10000"
          :projects="projects"
          placeholder="记下新的进展…"
          @select-project="pid = $event"
          @save="submit"
        />
        <SelectField
          v-if="form.type === 'note'"
          v-model="pid"
          :options="projects"
          aria-label="关联项目"
        />
        <WorkMerge
          v-else-if="form.type === 'merge'"
          ref="mergeForm"
          v-model="targets"
          v-model:title="text"
          :suggestions="board?.suggestions ?? []"
          :item="form.item"
          :items="mergeable"
          :today="filter.from"
          :origin="origin"
          :busy="busy || stale"
        />
        <Input
          v-else
          v-model="text"
          :maxlength="form.type === 'rename' ? 120 : workPlanLimit"
          :aria-label="labels[form.type]"
          @keydown.enter="!$event.isComposing && submit()"
        />
        <div class="toolbar">
          <span class="grow" /><Button variant="outline" :disabled="busy" @click="cancel">
            取消
          </Button><Button
            :disabled="
              busy
                || stale
                || (form.type === 'merge' ? !mergeForm?.canSave : form.type !== 'pin' && !text.trim())
            "
            @click="submit"
          >
            保存
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </section>
</template>

<style scoped>
.board {
  min-width: 0;
  container-type: inline-size;
}
.sections,
.summary,
.actions {
  flex-wrap: wrap;
  margin-block: 12px;
  gap: 6px;
}
.summary {
  border-bottom: var(--hairline) solid var(--color-border);
  padding-bottom: 12px;
}
.search {
  margin-bottom: 12px;
}
.search input {
  min-width: 0;
  width: 0;
}
.resume {
  background: var(--color-surface-tertiary);
  border: var(--hairline) solid var(--color-border);
  border-radius: 16px;
  padding: 12px 16px;
  margin: 12px 0;
}
.suggestions {
  margin-block: 12px;
}
.suggestions summary {
  cursor: var(--cursor-interaction);
  font-weight: 500;
}
.suggestions .entry {
  padding-top: 12px;
  overflow-wrap: anywhere;
}
.suggestions .copy {
  max-height: 9em;
  overflow: auto;
}
.suggestions .entry > strong,
.suggestions .copy small {
  display: block;
}
.itemHead,
.fact {
  width: 100%;
  display: flex;
  gap: 10px;
  align-items: center;
  text-align: left;
  padding: 12px 0;
  overflow-wrap: anywhere;
}
.itemHead {
  color: inherit;
  border: 0;
  background: none;
  cursor: var(--cursor-interaction);
}
.source {
  display: block;
  margin-top: 3px;
}
.itemHead strong {
  font-size: 14px;
}
.entry > .copy,
.resume > .copy {
  max-height: 8em;
  overflow: auto;
}
.resume .itemHead strong {
  font-size: 16px;
}
.itemHead:hover {
  opacity: 0.78;
}
.entry,
.fact {
  border-bottom: var(--hairline) solid var(--color-border);
}
.grow {
  min-width: 0;
}
svg {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
}
.rotate {
  transform: rotate(90deg);
}
.muted,
small,
time {
  color: var(--sub);
  font-size: 12px;
}
.copy {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.68;
  margin: 5px 0;
}
.subhead {
  margin-top: 22px;
}
.work-form {
  width: min(520px, 95vw);
  max-height: 90dvh;
  overflow: auto;
}
.work-form.merging {
  width: min(620px, 95vw);
  gap: 10px;
  overflow-wrap: anywhere;
}
@container (max-width:460px) {
  .fact,
  .itemHead,
  .resume .toolbar {
    flex-wrap: wrap;
  }
  .fact .grow,
  .itemHead .grow {
    flex-basis: 70%;
  }
  .summary :deep(.quick-filters) {
    width: 100%;
    max-width: none;
  }
}
</style>
