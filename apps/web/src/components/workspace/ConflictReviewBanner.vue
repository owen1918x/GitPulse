<script setup lang="ts">
import type { TextFilePayload } from '@gitpulse/shared';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-vue-next';
import { ref } from 'vue';
import { Button } from '@/components/ui';
import FileDiffViewer from './FileDiffViewer.vue';

defineProps<{
  filename: string
  localContent: string
  diskSnapshot: TextFilePayload
  saving?: boolean
}>();

const emit = defineEmits<{
  adoptDisk: []
  overwriteDisk: []
  dismiss: []
}>();

const showDiff = ref(true);
const confirmingForce = ref(false);
</script>

<template>
  <section class="conflict-banner" role="alert">
    <header class="conflict-head">
      <div class="conflict-title">
        <AlertTriangle :size="15" />
        <strong>文件在磁盘上已被外部修改</strong>
        <span class="muted">为避免覆盖外部变更，请先核对差异再决定保留哪一侧。</span>
      </div>
      <div class="conflict-actions">
        <Button variant="quiet" size="sm" @click="showDiff = !showDiff">
          <ChevronDown v-if="showDiff" :size="13" />
          <ChevronRight v-else :size="13" />
          {{ showDiff ? '收起差异' : '查看差异' }}
        </Button>
        <Button variant="outline" size="sm" :disabled="saving" @click="emit('adoptDisk')">
          采用磁盘版本
        </Button>
        <template v-if="!confirmingForce">
          <Button variant="destructive" size="sm" :disabled="saving" @click="confirmingForce = true">
            用本地覆盖磁盘
          </Button>
        </template>
        <template v-else>
          <Button variant="destructive" size="sm" :disabled="saving" @click="confirmingForce = false; emit('overwriteDisk')">
            确认强制覆盖
          </Button>
          <Button variant="quiet" size="sm" @click="confirmingForce = false">
            取消
          </Button>
        </template>
        <Button variant="quiet" size="sm" @click="emit('dismiss')">
          暂不处理
        </Button>
      </div>
    </header>

    <div v-if="showDiff" class="conflict-diff">
      <div class="conflict-legend">
        <span>左侧：磁盘最新内容</span>
        <span>右侧：你的未保存草稿</span>
      </div>
      <FileDiffViewer
        :old-content="diskSnapshot.content"
        :new-content="localContent"
        :filename="filename"
        :show-toolbar="false"
        disable-file-header
      />
    </div>
  </section>
</template>

<style scoped>
.conflict-banner {
  display: flex;
  flex-direction: column;
  border-bottom: var(--border-hairline-width) solid var(--color-border-warning);
  background: var(--color-background-warning-soft);
  flex-shrink: 0;
}
.conflict-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
}
.conflict-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-xs);
  color: var(--color-text-warning);
}
.conflict-title strong {
  color: var(--color-text);
  font-weight: 600;
}
.conflict-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.conflict-diff {
  display: flex;
  flex-direction: column;
  max-height: 280px;
  border-top: var(--border-hairline-width) solid var(--color-border);
  background: var(--color-surface);
}
.conflict-legend {
  display: flex;
  justify-content: space-between;
  padding: 4px 12px;
  font-size: 11px;
  color: var(--color-text-secondary);
  background: var(--color-surface-secondary);
  border-bottom: var(--border-hairline-width) solid var(--color-border-subtle);
}
</style>
