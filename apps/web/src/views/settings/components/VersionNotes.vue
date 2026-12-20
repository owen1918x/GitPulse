<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import Disclosure from '@/components/ui/Disclosure.vue';
import { desktop, desktopInfo } from '@/layouts/desktop';
import { availableVersion } from '@/layouts/updateCheck';

const bundled = import.meta.glob<string>('../../../../../../docs/releases/[0-9]*.md', { eager: true, query: '?raw', import: 'default' });
const current = computed(() => Object.entries(bundled).find(([path]) => path.endsWith(`/${desktopInfo.value?.version}.md`))?.[1]);
const notes = ref('');
const loading = ref(false);
watch(availableVersion, async (version, _, cleanup) => {
  let cancelled = false;
  cleanup(() => {
    cancelled = true;
  });
  notes.value = '';
  loading.value = Boolean(version);
  if (version) {
    const text = await desktop?.updateNotes?.().catch(() => '');
    if (!cancelled) {
      notes.value = text || '';
      loading.value = false;
    }
  }
}, { immediate: true });
const lines = computed(() => (availableVersion.value ? notes.value : current.value || '').split(/\r?\n/).filter(Boolean).map(line => line.replace(/^- /, '')));
</script>

<template>
  <div v-if="availableVersion || current">
    <p v-if="loading" class="muted" role="status">
      正在读取版本日志…
    </p>
    <p v-else-if="!lines.length" class="muted">
      暂无版本日志，可前往 GitHub 发行页查看。
    </p>
    <Disclosure v-else :key="availableVersion" :default-open="!!availableVersion">
      <template #title>
        {{ availableVersion || desktopInfo?.version }} 版本更新日志
      </template>
      <ul class="notes">
        <li v-for="(line, i) in lines" :key="i">
          {{ line }}
        </li>
      </ul>
    </Disclosure>
  </div>
</template>

<style scoped>
.notes {
  display: grid;
  gap: 6px;
  padding-inline-start: 20px;
  list-style: disc;
  line-height: 1.65;
  max-height: 200px;
  overflow: auto;
  overflow-wrap: anywhere;
}
.notes li::marker {
  color: var(--color-text-tertiary);
}
</style>
