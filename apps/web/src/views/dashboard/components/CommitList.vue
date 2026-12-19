<script setup lang="ts">
import type { Row } from '@gitpulse/shared';
import { ChevronRight, GitBranch, GitCommitHorizontal, LoaderCircle, Search, X } from 'lucide-vue-next';
import { ref } from 'vue';
import { useApp } from '@/client';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
} from '@/components/ui';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';
import CompactActivity from './CompactActivity.vue';

const { analysis, expanded, detailsPending, detailCount, detailError: error, drill, back, retry, detailStats: stats, search, offset, pick, key, name, clock, list } = useStatistics();

const { state, filter, post, save, notify } = useApp();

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
  const button = event.currentTarget as HTMLElement;
  const next = direction === 1 ? button.nextElementSibling : button.previousElementSibling;
  if (next instanceof HTMLElement && next.matches('.commit'))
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
    <div ref="list" class="commits" :tabindex="drill || analysis ? -1 : undefined" :role="analysis ? 'region' : undefined" :aria-label="analysis ? '提交明细' : undefined">
      <div v-if="drill || analysis || expanded" class="toolbar">
        <h2 class="grow">
          提交明细 <small v-if="analysis" class="muted">{{ detailCount }}</small>
        </h2>
        <Button v-if="pick" class="picked" variant="outline" :title="key" @click="drill ? back() : (pick = key = '')">
          <span class="ellipsis">{{ pick }} · {{ key }}</span><X />
        </Button>
        <label class="search"><Search :size="15" /><Input v-model="search" type="search" aria-label="搜索提交、作者、文件" placeholder="搜索提交、作者、文件" @keydown.esc="search = ''" /></label>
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
          <span>作者时间</span><span /><span>提交说明</span><span>项目</span><span>作者</span><span>哈希</span><span>新增</span><span>删除</span><span />
        </div>
        <button
          v-for="r in stats.rows"
          :key="r.hash + r.pid"
          class="commit"
          :title="[r.subject, name(r.pid), r.person, r.date, r.hash].join(' · ')"
          @keydown.up.prevent="move($event, -1)"
          @keydown.down.prevent="move($event, 1)"
          @click="inspect(r)"
        >
          <time>{{ r.date.slice(5) }} {{ clock.format(r.ts * 1000) }}</time><GitCommitHorizontal />
          <span class="ellipsis">{{ r.subject }}</span>
          <small class="ellipsis">{{ name(r.pid) }}</small><small class="ellipsis">{{
            r.person
          }}</small><code>{{ r.hash.slice(0, 7) }}</code>
          <small v-if="r.reason" class="reason ellipsis">{{ r.reason }}</small><template v-else>
            <span class="link">+{{ r.add }}</span><span class="danger">−{{ r.del }}</span>
          </template>
          <ChevronRight />
        </button>
      </template>
      <div v-if="!detailsPending && stats.rows.length && stats.total > 50" class="toolbar">
        <Button variant="outline" :disabled="!offset" @click="offset -= 50">
          上一页
        </Button>{{ offset + 1 }} – {{ offset + stats.rows.length }} / {{ stats.total
        }}<Button variant="outline" :disabled="offset + 50 >= stats.total" @click="offset += 50">
          下一页
        </Button>
      </div>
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
  .commit :is(code, small:not(.reason)),
  .commit-labels span:nth-child(n + 4):nth-child(-n + 6) {
    display: none;
  }
}
@container (max-width:400px) {
  .commit-labels,
  .commit {
    grid-template-columns: 82px minmax(0, 1fr) 44px 44px;
    gap: 4px;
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
