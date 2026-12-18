<script setup lang="ts">
import { Button, Checkbox, SelectField } from '@/components/ui';
import WorkspaceDate from '@/components/WorkspaceDate.vue';
import { useReports } from '../composables/useReports';

const {
  kind,
  mode,
  range,
  align,
  state,
  busy,
  sample,
  aiSample,
  canInherit,
  inherit,
  panel,
  create,
} = useReports();
</script>

<template>
  <form class="panel stack" :aria-busy="busy" @submit.prevent="create">
    <h3>生成工作报告</h3>
    <div class="toolbar">
      <label>周期<SelectField
        v-model="kind"
        aria-label="周期"
        :options="['日报', '周报', '月报', '自定义']"
        :disabled="busy"
        @update:model-value="align"
      /></label>
      <div class="report-date">
        开始日期<WorkspaceDate v-model="range.from" label="开始日期" :disabled="busy" required @change="align" />
      </div>
      <div class="report-date">
        结束日期<WorkspaceDate
          v-model="range.to"
          label="结束日期"

          :min="range.from"
          :disabled="busy || kind !== '自定义'"
          required
        />
      </div>
      <label>生成方式<SelectField
        v-model="mode"
        aria-label="生成方式"
        :options="[
          { label: '整理提交说明', value: '提交' },
          { label: '纯数据统计', value: '数据' },
          { label: 'AI 总结', value: 'AI' },
        ]"
        :disabled="busy"
      /></label>
    </div>
    <div class="muted">
      范围沿用当前筛选 ·
      {{ range.ids.length ? `${range.ids.length} 个项目` : range.group || range.tag || '全部项目' }}
      ·
      {{ range.people.join('、') || range.team || '全部人员' }}
    </div>
    <div v-if="mode === 'AI'" class="notice">
      将按「{{ state.config.aiMode }}」模式调用所配置的 AI 服务。当前提示词为「{{
        state.config.template
      }}」。<RouterLink to="/ai">查看 AI 配置</RouterLink>
      <Button variant="outline" type="button" :disabled="busy" @click="sample">
        预览 AI 输入
      </Button>
      <template v-if="aiSample">
        <p>根据当前索引预览，同步后内容可能更新。</p>
        <pre>{{ aiSample }}</pre>
      </template>
    </div>
    <label v-if="canInherit" class="toolbar"><Checkbox :model-value="!!inherit" :disabled="busy" @update:model-value="inherit = $event === true ? canInherit : ''" />继承手动补充内容，正文重新生成</label>
    <div class="toolbar">
      <Button :disabled="busy">
        {{ busy ? '同步并生成中…' : '同步并生成' }}
      </Button><Button
        variant="outline"
        type="button"
        :disabled="busy"
        @click="panel = ''"
      >
        取消
      </Button>
    </div>
  </form>
</template>

<style scoped>
form .toolbar label,
.report-date {
  display: grid;
  gap: 6px;
  flex: 1;
  min-width: min(150px, 100%);
  color: var(--sub);
  font-size: 12px;
}
form label :is(input, [role='combobox']) {
  width: 100%;
  min-width: 0;
  color: var(--ink);
}
form {
  position: relative;
  overflow: hidden;
}
form[aria-busy='true']::after {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 2px;
  background: var(--blue);
}
@media (prefers-reduced-motion: no-preference) {
  form[aria-busy='true']::after {
    width: 35%;
    animation: progress 1.2s ease-in-out infinite;
  }
  @keyframes progress {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(300%);
    }
  }
}
</style>
