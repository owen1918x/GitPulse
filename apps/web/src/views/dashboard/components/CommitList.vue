<script setup lang="ts">
import type { Row } from '@gitpulse/shared';
import { ChevronRight, GitBranch, GitCommitHorizontal, Search, X } from 'lucide-vue-next';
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

const { analysis, expanded, stats, search, offset, pick, key, name, list } = useStatistics();

const { state, post, save, notify } = useApp();
function clock(ts: number) {
  return new Date(ts * 1000).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: state.config.zone,
  });
}

const detail = ref<Row>();
const source = ref('');
const loading = ref(false);
function inspect(row: Row) {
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
    <div ref="list" class="commits">
      <div v-if="analysis || expanded" class="toolbar">
        <h2 class="grow">
          提交明细
        </h2>
        <Button v-if="pick" variant="outline" @click="pick = ''">
          {{ pick }} · {{ key }}<X />
        </Button>
        <label class="search"><Search :size="15" /><Input v-model="search" placeholder="搜索提交、作者、文件" /></label>
      </div>
      <div v-if="!stats.rows.length" class="empty">
        <GitBranch />暂无匹配的提交
      </div>
      <CompactActivity v-else-if="!analysis" @inspect="inspect" /><template v-else>
        <button
          v-for="r in stats.rows"
          :key="r.hash + r.pid"
          class="commit"
          :title="[r.subject, name(r.pid), r.person, r.date, r.hash].join(' · ')"
          @click="inspect(r)"
        >
          <time>{{ r.date.slice(5) }} {{ clock(r.ts) }}</time><GitCommitHorizontal />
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
      <div v-if="stats.total > 50" class="toolbar">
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
    <DialogContent v-if="detail" class="stack">
      <DialogTitle>{{ detail.subject }}</DialogTitle>
      <DialogDescription>
        {{ detail.person }} · {{ detail.date }} · {{ name(detail.pid) }}
        {{ detail.reason }}
      </DialogDescription>
      <code>{{ detail.hash }}</code>
      <div v-if="detail.duplicate" class="warning">
        疑似重复 {{ detail.duplicate
        }}<Button v-if="detail.reason" variant="outline" @click="keep(detail.hash)">
          恢复计入
        </Button>
      </div>
      <div v-for="f in detail.files" :key="f.path" class="toolbar">
        <code class="grow">{{ f.path }}</code><small v-if="f.binary">二进制</small><template v-else>
          <span class="link">+{{ f.add }}</span><span class="danger">−{{ f.del }}</span>
        </template>
      </div>
      <Button variant="outline" :disabled="loading" @click="loadDiff">
        {{ loading ? '正在读取差异…' : '从本地读取代码差异' }}
      </Button>
      <pre v-if="source">{{ source }}</pre>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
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
  scroll-margin-top: 82px;
}
.commit {
  display: grid;
  grid-template-columns: 80px 15px minmax(64px, 1fr) 14% 12% 52px 55px 55px 14px;
  width: 100%;
  min-height: 36px;
  font-size: 13px;
  justify-content: start;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  text-align: left;
  padding: 7px 5px;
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
@container (max-width:640px) {
  .commit {
    grid-template-columns: 80px 14px 1fr 50px 50px 14px;
  }
  .commit :is(code, small:not(.reason)) {
    display: none;
  }
}
.commit small {
  display: block;
}
.commit > svg {
  color: var(--muted);
}
</style>
