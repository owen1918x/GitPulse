<script setup lang="ts">
import { ProgressIndicator, ProgressRoot } from 'reka-ui';
import { computed } from 'vue';
import { progress } from '@/layouts/updateCheck';

const labels = { downloading: '正在下载', verifying: '正在校验文件', preparing: '准备安装' };
const percent = computed(() => {
  const p = progress.value;
  if (p?.phase === 'downloading' && p.total)
    return Math.min(100, Math.floor(p.received / p.total * 100));
  return null;
});
function size(bytes: number) {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.floor(bytes / 1024)} KB`;
}
</script>

<template>
  <div v-if="progress" class="meter">
    <div class="toolbar">
      <strong class="grow" role="status">{{ labels[progress.phase] }}</strong>
      <span v-if="progress.phase === 'downloading'" class="muted">
        {{ size(progress.received) }}<template v-if="percent !== null && progress.total"> / {{ size(progress.total) }} · {{ percent }}%</template>
      </span>
    </div>
    <ProgressRoot class="track" :model-value="percent" :aria-label="labels[progress.phase]">
      <ProgressIndicator :style="percent === null ? undefined : { transform: `translateX(${percent - 100}%)` }" />
    </ProgressRoot>
  </div>
</template>

<style scoped>
.meter {
  display: grid;
  gap: 9px;
  font-size: 13px;
}
.track {
  overflow: hidden;
  height: 5px;
  border-radius: var(--radius-sm);
  background: var(--soft);
}
.track > div {
  height: 100%;
  background: var(--blue);
  border-radius: inherit;
  transition: transform 150ms linear;
}
.track[data-state='indeterminate'] > div {
  width: 35%;
  animation: slide 1.1s ease-in-out infinite alternate;
}
@keyframes slide {
  to {
    transform: translateX(185%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .track > div {
    animation: none !important;
    transition: none;
  }
}
</style>
