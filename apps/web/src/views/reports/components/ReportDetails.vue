<script setup lang="ts">
import { formatInTimeZone } from 'date-fns-tz';
import { CircleAlert } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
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
  const sources = current.value?.projectSources;
  if (sources) {
    const colors = new Map(state.projects.map(p => [p.id, p.color]));
    const seen = new Map<string, number>();
    for (const item of sources)
      seen.set(item.name, (seen.get(item.name) || 0) + 1);
    return sources.map(item => ({
      ...item,
      name: seen.get(item.name) === 1 ? item.name : `${item.name} · ${item.id.slice(0, 8)}`,
      color: colors.get(item.id),
    }));
  }
  const counts = new Map<string, number>();
  for (const ref of current.value?.refs ?? []) {
    const found = /^(.+) [a-f0-9]{40,64}$/.exec(ref);
    if (found)
      counts.set(found[1], (counts.get(found[1]) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({
    name,
    count,
    id: name,
    color: undefined,
  }));
});
const notes = computed(() =>
  (current.value?.refs ?? [])
    .filter(ref => /^工作记录 \d{4}-\d{2}-\d{2} /.test(ref))
    .map(ref => ({ ref, text: state.notes.find(note => note.id === ref.split(' ').at(-1))?.text })),
);
const expanded = ref(false);
watch(() => current.value?.id, () => {
  expanded.value = false;
});
</script>

<template>
  <div v-if="current" class="details">
    <section>
      <div class="toolbar">
        <h2 class="grow">
          报告版本
        </h2>
        <Button variant="link" :disabled="busy" data-report-action="regenerate" @click="generate(current)">
          重新生成
        </Button>
      </div>
      <SelectField
        aria-label="历史版本"
        :options="versions.map(r => ({
          label: `V${r.version} · ${r.state}`,
          description: formatInTimeZone(r.time, state.config.zone, 'yyyy-MM-dd HH:mm'),
          value: r.id,
        }))"
        :model-value="current.id"
        :disabled="busy"
        @update:model-value="openVersion"
      />
      <div v-if="!changed" class="toolbar actions">
        <Button v-if="current.id !== versions[0]?.id" variant="outline" :disabled="busy || !body.trim()" @click="edit">
          恢复为新版本
        </Button>
        <Button v-if="current.state !== '已确认'" :disabled="busy" @click="transition('已确认')">
          确认报告
        </Button>
        <Button v-if="current.state !== '已归档'" variant="outline" :disabled="busy" @click="transition('已归档')">
          归档
        </Button>
      </div>
      <p v-if="changed">
        保存修改后，可确认或归档新版本。
      </p>
      <p v-else-if="current.state !== '已确认'">
        确认仅更新本地状态，不会发送至 Slack。
      </p>
      <div v-if="state.config.slack || current.target || current.delivery !== '未发送'" class="delivery">
        <p>Slack · {{ current.delivery }} {{ current.target }}</p>
        <template v-if="current.delivery === '结果待核实'">
          <p><CircleAlert :size="14" /> 发送中断，请先核对该频道中的消息。</p>
          <div class="toolbar actions">
            <Button variant="outline" :disabled="busy || !!changed" @click="reconcile(true)">
              已收到
            </Button>
            <Button variant="outline" :disabled="busy || !!changed" @click="reconcile(false)">
              未收到
            </Button>
          </div>
        </template>
        <Button
          v-else-if="state.config.slack && current.state !== '已归档' && !['已发送', '发送中'].includes(current.delivery)"
          variant="outline"
          :disabled="busy || !!changed"
          data-report-action="review" @click="preview"
        >
          审核 Slack 消息
        </Button>
      </div>
    </section>
    <section>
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
        <span v-if="current.status !== '完整'"> · {{ current.status }}</span>
      </p>
      <div v-for="group in expanded ? groups : groups.slice(0, 5)" :key="group.id" class="source">
        <i :style="{ background: group.color || 'var(--blue)' }" />
        <span class="ellipsis" :title="group.name">{{ group.name }}</span>{{ group.count }}
      </div>
      <p v-if="!current.projectSources && groups.length">
        旧版按名称汇总，无法区分同名项目。
      </p>
      <Button v-if="groups.length > 5" variant="link" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起项目' : `查看全部 ${groups.length} 个项目` }}
      </Button>
    </section>
    <section :key="current.id">
      <h2>工作记录 <span>{{ notes.length }}</span></h2>
      <p v-if="!notes.length">
        该版本未关联工作记录
      </p>
      <template v-else>
        <p v-for="n in notes.slice(0, 2)" :key="n.ref" class="note">
          {{ n.text || '记录已移除' }}
        </p>
        <details v-if="notes.length > 2">
          <summary>其余 {{ notes.length - 2 }} 条记录</summary>
          <p v-for="n in notes.slice(2)" :key="n.ref" class="note">
            {{ n.text || '记录已移除' }}
          </p>
        </details>
        <p>这里显示最新记录，正文保留生成时的内容。</p>
      </template>
    </section>
    <section><ReportPolish :key="current.id" /></section>
  </div>
</template>

<style scoped>
.details {
  overflow-wrap: anywhere;
  font-size: 13px;
}
section,
.delivery {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 9px;
}
section + section {
  margin-top: 18px;
  padding-top: 16px;
  border-top: var(--hairline) solid var(--color-border);
}
.details p,
h2 span {
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  color: var(--sub);
  line-height: 1.7;
}
h2 span {
  margin-left: 4px;
}
.details [role='combobox'] {
  max-width: 100%;
  width: 100%;
}
.details :deep([data-slot='select-value']) {
  font-size: 12px;
  white-space: normal;
  line-height: 1.45;
}
.details :deep([data-slot='select-value'] .muted) {
  white-space: nowrap;
}
.details button[role='combobox'] {
  height: auto;
  padding-block: 7px;
}
.actions {
  gap: 6px;
}
.actions button {
  flex: 1;
}
.delivery {
  padding-top: 10px;
  border-top: var(--hairline) solid var(--color-border-subtle);
}
.delivery svg {
  vertical-align: -2px;
  color: var(--red);
}
.source {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}
.source i {
  width: 7px;
  height: 7px;
  border-radius: 2px;
}
.details .note {
  font-size: 13px;
  color: var(--ink);
  white-space: pre-wrap;
  padding-left: 10px;
  border-left: 2px solid var(--edge);
}
details .note {
  margin-top: 8px;
}
summary {
  cursor: var(--cursor-interaction);
  color: var(--blue);
  font-size: 12px;
}
</style>
