<script setup lang="ts">
import { History } from 'lucide-vue-next';
import { computed } from 'vue';
import { Button, SelectField } from '@/components/ui';
import { useReports } from '../composables/useReports';
import ReportPolish from './ReportPolish.vue';

const {
  state,
  current,
  versions,
  busy,
  open,
  generate,
  tab,
  body,
  changed,
  edit,
  transition,
  preview,
  reconcile,
} = useReports();
function openVersion(value: string | number) {
  const item = versions.value.find(r => r.id === value);
  if (item)
    open(item);
}

const groups = computed(() => {
  const counts = new Map<string, number>();
  for (const ref of current.value?.refs ?? []) {
    const found = /^(.+) [a-f0-9]{40,64}$/.exec(ref);
    if (found)
      counts.set(found[1], (counts.get(found[1]) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({
    name,
    count,
    color: state.projects.find(p => p.name === name)?.color,
  }));
});
const notes = computed(() =>
  (current.value?.refs ?? [])
    .filter(ref => /^工作记录 \d{4}-\d{2}-\d{2} /.test(ref))
    .map(ref => ({ ref, text: state.notes.find(note => note.id === ref.split(' ').at(-1))?.text })),
);
</script>

<template>
  <div v-if="current" class="details">
    <div class="toolbar">
      <h2 class="grow">
        报告来源
      </h2>
      <Button variant="link" @click="tab = '来源'">
        明细
      </Button>
    </div>
    <p v-if="current.status === '不可用'">
      统计不可用
    </p>
    <p v-else>
      {{ current.metrics.count }} 次提交 · {{ current.metrics.active }} 个项目
    </p>
    <div v-for="group in groups" :key="group.name" class="toolbar source">
      <i :style="{ background: group.color || 'var(--blue)' }" /><span
        class="grow ellipsis"
        :title="group.name"
      >{{ group.name }}</span>{{ group.count }}
    </div>
    <hr>
    <h2>工作记录</h2>
    <p v-if="!notes.length" class="muted">
      该版本未关联工作记录
    </p>
    <p v-for="n in notes" :key="n.ref">
      {{ n.text || '记录已移除' }}
    </p>
    <p v-if="notes.length" class="muted small">
      此处显示当前记录，正文保留生成时的版本。
    </p>
    <hr>
    <ReportPolish :key="current.id" />
    <hr>
    <div class="toolbar">
      <span class="toolbar muted"><History :size="13" /> 版本</span>
      <SelectField
        aria-label="历史版本"
        :options="
          versions.map(r => ({
            label: `V${r.version} · ${new Date(r.time).toLocaleString()} · ${r.state}`,
            value: r.id,
          }))
        "
        :model-value="current.id"
        :disabled="busy"
        @update:model-value="openVersion"
      />
      <span class="muted">{{ current.delivery }} {{ current.target }}</span>
      <div class="grow" />
      <Button variant="outline" :disabled="busy" @click="generate(current)">
        重新生成
      </Button>
    </div>

    <section v-if="current.delivery === '结果待核实'" class="stack">
      <p>发送中断。请核对 Slack 频道 {{ current.target }} 中的消息后再选择。</p>
      <div class="toolbar">
        <Button variant="outline" :disabled="busy || !!changed" @click="reconcile(true)">
          已收到
        </Button>
        <Button variant="outline" :disabled="busy || !!changed" @click="reconcile(false)">
          未收到
        </Button>
      </div>
    </section>
    <div class="grow" />
    <div class="toolbar">
      <Button
        v-if="!changed && current.id !== versions[0]?.id"
        :disabled="busy || !body.trim()"
        @click="edit"
      >
        恢复为新版本
      </Button>
      <Button
        v-if="!changed && current.state !== '已确认'"
        :disabled="busy"
        @click="transition('已确认')"
      >
        确认报告
      </Button>
      <Button
        v-if="!changed && current.state !== '已归档'"
        variant="outline"
        :disabled="busy"
        @click="transition('已归档')"
      >
        归档
      </Button>
      <Button
        v-if="
          state.config.slack
            && current.state !== '已归档'
            && !['已发送', '发送中', '结果待核实'].includes(current.delivery)
        "
        variant="outline"
        :disabled="busy || !!changed"
        @click="preview"
      >
        审核 Slack 消息
      </Button>
    </div>
    <p class="muted small">
      确认仅更新本地状态，不会发送至 Slack。
    </p>
  </div>
</template>

<style scoped>
.details {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 100%;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.details p {
  line-height: 1.75;
  margin: 0;
}
.details [role='combobox'] {
  max-width: 100%;
}
.source {
  padding: 2px 0;
}
.source i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
hr {
  margin: 9px 0;
  border-color: var(--line);
}
.details .toolbar:last-of-type button {
  flex: 1;
}
</style>
