<script setup lang="ts">
import type { DiffComparisonSource, DiffComparisonTarget, DiffRefsResponse } from '@gitpulse/shared';
import { GitBranch, GitCommitHorizontal, RefreshCw } from 'lucide-vue-next';
import { computed } from 'vue';
import { Button, SegmentedControl, SelectField } from '@/components/ui';

const props = defineProps<{
  target: DiffComparisonTarget
  refsData?: DiffRefsResponse | null
  loading?: boolean
}>();

const emit = defineEmits<{
  'update:target': [next: DiffComparisonTarget]
  'refresh': []
}>();

const sourceOptions: { label: string, value: DiffComparisonSource }[] = [
  { label: '未提交', value: 'uncommitted' },
  { label: '未暂存', value: 'unstaged' },
  { label: '已暂存', value: 'staged' },
  { label: '对比分支', value: 'branch' },
  { label: '单次提交', value: 'commit' },
];

const source = computed<DiffComparisonSource>({
  get: () => props.target.source,
  set(nextSource) {
    if (nextSource === 'branch') {
      emit('update:target', {
        source: 'branch',
        baseBranch: props.target.baseBranch || props.refsData?.defaultBaseBranch || props.refsData?.branches[0] || 'main',
      });
    }
    else if (nextSource === 'commit') {
      emit('update:target', {
        source: 'commit',
        commitSha: props.target.commitSha || props.refsData?.recentCommits[0]?.sha || '',
      });
    }
    else {
      emit('update:target', { source: nextSource });
    }
  },
});

const branchOptions = computed(() =>
  (props.refsData?.branches ?? []).map(b => ({ label: b, value: b })),
);

const commitOptions = computed(() =>
  (props.refsData?.recentCommits ?? []).map(c => ({
    label: `${c.shortSha} · ${c.subject}`,
    value: c.sha,
  })),
);

const selectedBranch = computed<string>({
  get: () => props.target.baseBranch || props.refsData?.defaultBaseBranch || '',
  set(baseBranch) {
    emit('update:target', { source: 'branch', baseBranch });
  },
});

const selectedCommit = computed<string>({
  get: () => props.target.commitSha || props.refsData?.recentCommits[0]?.sha || '',
  set(commitSha) {
    emit('update:target', { source: 'commit', commitSha });
  },
});
</script>

<template>
  <div class="diff-compare-bar" aria-label="Git 差异对比目标">
    <SegmentedControl v-model="source" :options="sourceOptions" aria-label="差异来源" />

    <div v-if="source === 'branch' && branchOptions.length" class="compare-picker">
      <GitBranch :size="13" class="muted" />
      <SelectField
        v-model="selectedBranch"
        :options="branchOptions"
        aria-label="选择基准分支"
        placeholder="基准分支"
      />
    </div>

    <div v-else-if="source === 'commit' && commitOptions.length" class="compare-picker commit-picker">
      <GitCommitHorizontal :size="13" class="muted" />
      <SelectField
        v-model="selectedCommit"
        :options="commitOptions"
        aria-label="选择提交记录"
        placeholder="选择提交"
      />
    </div>

    <span class="grow" />
    <Button
      variant="quiet"
      size="sm"
      :disabled="loading"
      title="刷新差异"
      @click="emit('refresh')"
    >
      <RefreshCw :size="13" :class="{ spin: loading }" />刷新
    </Button>
  </div>
</template>

<style scoped>
.diff-compare-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 12px;
  background: var(--color-surface-secondary);
  border-bottom: var(--border-hairline-width) solid var(--color-border);
  flex-shrink: 0;
}
.compare-picker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 160px;
  max-width: 240px;
}
.compare-picker.commit-picker {
  min-width: 220px;
  max-width: 360px;
}
.spin {
  animation: diff-spin 0.9s linear infinite;
}
@keyframes diff-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
