<script setup lang="ts">
import type { CommitRule } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { Button, Checkbox, Input, SelectField, Switch } from '@/components/ui';
import { settingsLink } from '@/layouts/desktop';
import { usePreferences } from '../composables/usePreferences';

const { state, c } = usePreferences();
const { post, notify } = useApp();
const target = ref(state.projects.find(p => !p.link && p.id === settingsLink.value.project)?.id ?? '');
const linkedRule = settingsLink.value.rule;
if (linkedRule && /^\d+$/.test(linkedRule)) {
  // Retry when rules arrive on a cold start; the frame lets the dialog's own initial focus run first.
  const stop = watch(() => c.value.rules.length, () => {
    requestAnimationFrame(() => {
      const row = document.getElementById(`rule-${linkedRule}`);
      if (!row)
        return;
      stop();
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'center' });
    });
  }, { immediate: true, flush: 'post' });
}
const projects = computed(() => state.projects.filter(p => !p.link));
const projectOptions = computed(() => [{ label: '选择项目', value: '' }, ...projects.value.map(p => ({ value: p.id, label: p.name, description: p.path }))]);
const teams = computed(() => [...new Set(Object.values(c.value.aliases).map(a => a.team).filter(Boolean))]);
const people = computed(() => [{ label: '仅本人', value: 'me' }, { label: '已关注人员', value: 'following' }, { label: '全部人员', value: 'all' }, ...teams.value.map(t => ({ label: `团队 · ${t}`, value: `team:${t}` })), ...c.value.collections.map(g => ({ label: `集合 · ${g.name}`, value: `collection:${g.id}` }))]);
const flags = [['merges', '合并提交'], ['includeBots', '机器人提交'], ['smart', '智能去重']] as const;
const options = [{ label: '继承全局', value: 'inherit' }, { label: '开启', value: 'on' }, { label: '关闭', value: 'off' }];
function override(field: typeof flags[number][0], v: string) {
  const id = target.value;
  const next = { ...c.value.overrides[id] };
  if (v === 'inherit')
    delete next[field];
  else next[field] = v === 'on';
  if (Object.keys(next).length)
    c.value.overrides[id] = next;
  else delete c.value.overrides[id];
}
const draft = ref<CommitRule>();
const index = ref(-1);
const preview = ref<{ count: number, samples: string[] }>();
const loading = ref(false);
function edit(i = -1) {
  index.value = i;
  draft.value = i < 0 ? { name: '', enabled: true, projects: [], field: '提交信息', match: '包含', pattern: '' } : JSON.parse(JSON.stringify(c.value.rules[i]));
}
watch(draft, () => preview.value = undefined, { deep: true });
async function check() {
  const snapshot = JSON.stringify(draft.value);
  loading.value = true;
  try {
    const result = await post<{ count: number, samples: string[] }>('/rule-preview', draft.value);
    if (snapshot === JSON.stringify(draft.value))
      preview.value = result;
  }
  catch { notify('请检查规则名称、匹配内容或正则表达式。', 'error'); }
  finally { loading.value = false; }
}
function apply() {
  if (!draft.value || !preview.value)
    return;
  if (index.value < 0)
    c.value.rules.push(draft.value);
  else c.value.rules[index.value] = draft.value;
  draft.value = undefined;
}
const search = ref('');
</script>

<template>
  <section class="panel stack rules">
    <h2>统计范围</h2>
    <div class="setting">
      <span>默认统计人员<small v-if="c.defaultScope === 'me' && !c.me">请在人员管理中标记本人。</small></span>
      <SelectField v-model="c.defaultScope" :options="people" aria-label="默认统计人员" />
    </div>
    <div class="setting">
      <span>项目统计规则<small>未单独设置的项目沿用全局规则。</small></span>
      <SelectField v-model="target" :options="projectOptions" aria-label="选择规则项目" />
    </div>
    <template v-if="target">
      <label v-for="[field, label] in flags" :key="field" class="setting"> {{ field === 'smart' ? '' : '计入' }}{{ label }}
        <SelectField :aria-label="`${label}项目规则`" :options="options" :model-value="c.overrides[target]?.[field] === undefined ? 'inherit' : c.overrides[target][field] ? 'on' : 'off'" @update:model-value="override(field, $event)" /></label>
    </template>
  </section>
  <section class="panel stack rules">
    <div class="toolbar">
      <h2 class="grow">
        自定义排除规则
      </h2><Button variant="outline" :disabled="!!draft" @click="edit()">
        添加规则
      </Button>
    </div>
    <p v-if="!c.rules.length && !draft" class="muted">
      按提交信息、作者或邮箱排除记录。保存前可预览命中的提交。
    </p>
    <div v-for="(rule, i) in c.rules" :id="`rule-${i}`" :key="i" tabindex="-1" class="toolbar rule-row">
      <div class="grow">
        {{ rule.name }}<small>{{ rule.field }} · {{ rule.match }} · {{ rule.projects.length ? `${rule.projects.length} 个项目` : '全部项目' }}</small>
      </div>
      <Switch v-model="rule.enabled" :aria-label="rule.name" :disabled="!!draft" />
      <Button variant="link" :disabled="!!draft" @click="edit(i)">
        编辑
      </Button><Button variant="link" :disabled="!!draft" @click="c.rules.splice(i, 1)">
        移除
      </Button>
    </div>
    <div v-if="draft" class="stack">
      <Input v-model="draft.name" placeholder="规则名称" aria-label="规则名称" maxlength="80" />
      <div class="toolbar">
        <SelectField v-model="draft.field" aria-label="匹配字段" :options="['提交信息', '作者', '邮箱']" /><SelectField v-model="draft.match" aria-label="匹配方式" :options="['包含', '开头', '结尾', '完全匹配', '正则']" />
      </div>
      <Input v-model="draft.pattern" placeholder="匹配内容" aria-label="匹配内容" maxlength="256" />
      <details>
        <summary>{{ draft.projects.length ? `应用于 ${draft.projects.length} 个项目` : '应用于全部项目' }}</summary>
        <Input v-model="search" placeholder="搜索项目" /><div class="choices">
          <label v-for="p in projects.filter(p => p.name.toLowerCase().includes(search.toLowerCase()))" :key="p.id" class="toolbar"><Checkbox :model-value="draft.projects.includes(p.id)" @update:model-value="v => draft && (draft.projects = v ? [...draft.projects, p.id] : draft.projects.filter(id => id !== p.id))" />{{ p.name }}</label>
        </div>
      </details>
      <div v-if="preview">
        当前索引命中 {{ preview.count }} 条<small v-for="(s, i) in preview.samples" :key="i">{{ s }}</small>
      </div>
      <div class="toolbar">
        <Button variant="outline" :disabled="loading || !draft.name.trim() || !draft.pattern.trim()" @click="check">
          预览命中
        </Button><span class="grow" /><Button variant="link" @click="draft = undefined">
          取消
        </Button><Button :disabled="!preview" @click="apply">
          应用规则
        </Button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rule-row:focus {
  outline: 2px solid var(--blue);
  outline-offset: 3px;
  border-radius: var(--radius-xs);
}
.rules {
  min-width: 0;
  overflow-wrap: anywhere;
}
.rules small {
  display: block;
  color: var(--sub);
  margin-top: 4px;
}
.choices {
  max-height: 160px;
  overflow: auto;
}
.choices label {
  padding: 6px;
}
.rules summary {
  cursor: var(--cursor-interaction);
  margin-bottom: 8px;
}
</style>
