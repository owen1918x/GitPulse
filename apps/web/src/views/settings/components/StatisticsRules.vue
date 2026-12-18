<script setup lang="ts">
import { Button, SelectField, Switch, Textarea } from '@/components/ui';
import WorkspaceDate from '@/components/WorkspaceDate.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { c, since, range, options, defaults } = usePreferences();
</script>

<template>
  <div class="grid2">
    <section class="panel stack">
      <h2>提交统计</h2>
      <label class="setting">索引范围<SelectField
        v-model="range"
        aria-label="索引范围"
        :options="options.map(([value, label]) => ({ label, value }))"
      /></label>
      <div v-if="range === 'date'" class="setting">
        起始日期<WorkspaceDate v-model="since" label="起始日期" />
      </div>
      <small>索引范围在保存并再次同步后生效，已生成的报告仍使用原始快照。</small>
      <label><Switch v-model="c.merges" />计入合并提交</label>
      <label><Switch v-model="c.smart" />按补丁指纹智能去重</label>
      <small>默认只按项目和提交哈希去重。启用智能去重会调整统计结果。</small>
      <label>机器人名称或邮箱规则<Textarea v-model="c.bots" rows="4" /></label>
      <Button variant="link" @click="c.bots = defaults.bots">
        恢复默认机器人规则
      </Button>
    </section>
    <section class="panel stack">
      <h2>文件过滤</h2>
      <p class="muted">
        每行一个排除规则。使用 * 匹配文件名，** 匹配多级目录。项目还可以单独追加规则。
      </p>
      <label>全局排除列表<Textarea v-model="c.ignore" rows="11" /></label>
      <Button variant="link" @click="c.ignore = defaults.ignore">
        恢复默认文件规则
      </Button>
    </section>
  </div>
</template>
