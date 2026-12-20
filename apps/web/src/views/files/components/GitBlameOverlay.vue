<script setup lang="ts">
import type { BlameRange, BlameResponse } from '@gitpulse/shared';
import { History, RefreshCw, X } from 'lucide-vue-next';
import { Button } from '@/components/ui';

defineProps<{
  data?: BlameResponse | null
  loading?: boolean
  error?: string | null
}>();

const emit = defineEmits<{
  revealLine: [line: number]
  retry: []
  close: []
}>();

function formatRelative(unixSec: number): string {
  if (!unixSec)
    return '—';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diffSec < 60)
    return '刚刚';
  const min = Math.floor(diffSec / 60);
  if (min < 60)
    return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24)
    return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30)
    return `${day} 天前`;
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

function lineLabel(range: BlameRange): string {
  return range.startLine === range.endLine
    ? `L${range.startLine}`
    : `L${range.startLine}–${range.endLine}`;
}
</script>

<template>
  <aside class="blame-panel" aria-label="Git Blame 信息">
    <header class="blame-head">
      <div class="blame-title">
        <History :size="14" />
        <strong>Git Blame</strong>
        <span v-if="data?.status === 'success'" class="muted">{{ data.ranges.length }} 段提交归属</span>
      </div>
      <div class="blame-head-actions">
        <Button variant="ghost" uniform size="sm" :disabled="loading" title="重新加载" @click="emit('retry')">
          <RefreshCw :size="12" />
        </Button>
        <Button variant="ghost" uniform size="sm" aria-label="关闭 Blame" @click="emit('close')">
          <X :size="13" />
        </Button>
      </div>
    </header>

    <div class="blame-body scrollbar-on-hover">
      <p v-if="loading" class="blame-state muted">
        正在读取提交历史归属…
      </p>
      <div v-else-if="error" class="blame-state">
        <span>{{ error }}</span>
        <Button variant="outline" size="sm" @click="emit('retry')">
          重试
        </Button>
      </div>
      <p v-else-if="!data || data.status === 'untracked'" class="blame-state muted">
        该文件尚未纳入 Git 追踪，暂无 Blame 记录。
      </p>
      <p v-else-if="data.status === 'too-large'" class="blame-state muted">
        文件体积超过阈值，已跳过 Blame 计算。
      </p>
      <div v-else-if="data.status === 'timeout'" class="blame-state">
        <span class="muted">Git Blame 计算超时</span>
        <Button variant="outline" size="sm" @click="emit('retry')">
          重试
        </Button>
      </div>
      <div v-else-if="!data.ranges.length" class="blame-state muted">
        暂无行级归属记录。
      </div>
      <ul v-else class="blame-list">
        <li v-for="(range, i) in data.ranges" :key="`${range.startLine}-${range.sha}-${i}`">
          <button
            type="button"
            class="blame-row"
            @click="emit('revealLine', range.startLine)"
          >
            <code class="blame-lines">{{ lineLabel(range) }}</code>
            <code class="blame-sha" :class="{ uncommitted: range.uncommitted }">
              {{ range.uncommitted ? '未提交' : range.shortSha }}
            </code>
            <span class="blame-author">{{ range.author || '未知作者' }}</span>
            <span class="blame-summary">{{ range.summary || '（无提交说明）' }}</span>
            <span class="blame-time">{{ range.uncommitted ? '工作区' : formatRelative(range.authorTime) }}</span>
          </button>
        </li>
      </ul>
    </div>
  </aside>
</template>

<style scoped>
.blame-panel {
  display: flex;
  flex-direction: column;
  max-height: 220px;
  border-top: var(--hairline) solid var(--color-border);
  background: var(--color-surface-secondary);
  flex-shrink: 0;
}
.blame-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
  flex-shrink: 0;
}
.blame-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-xs);
}
.blame-head-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.blame-body {
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}
.blame-state {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  font-size: var(--text-xs);
}
.blame-list {
  list-style: none;
  margin: 0;
  padding: 4px;
}
.blame-row {
  width: 100%;
  display: grid;
  grid-template-columns: 74px 66px 110px minmax(0, 1fr) 74px;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text);
  font-size: 12px;
  text-align: left;
  min-height: 26px;
}
.blame-row:hover {
  background: var(--color-background-secondary-ghost-hover);
}
.blame-lines {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--color-text-secondary);
}
.blame-sha {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--color-text-info);
}
.blame-sha.uncommitted {
  color: var(--color-text-warning);
}
.blame-author {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text-secondary);
}
.blame-summary {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.blame-time {
  text-align: right;
  font-size: 11px;
  color: var(--color-text-tertiary);
}
@container editor (width < 520px) {
  .blame-row {
    grid-template-columns: auto auto minmax(0, 1fr) auto;
    gap: 4px 8px;
  }
  .blame-summary {
    grid-row: 2;
    grid-column: 1 / -1;
  }
}
</style>
