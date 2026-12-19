<script setup lang="ts">
import { Button, SelectField, Switch, Textarea } from '@/components/ui';
import WorkspaceDate from '@/components/WorkspaceDate.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';
import CommitRules from './CommitRules.vue';

const { c, since, range, options, defaults } = usePreferences();
</script>

<template>
  <div class="grid2">
    <section class="panel stack">
      <h2>提交统计</h2>
      <label class="setting"><span>索引范围<small>保存并再次同步后生效，历史报告保留原始快照。</small></span><SelectField
        v-model="range"
        aria-label="索引范围"
        :options="options.map(([value, label]) => ({ label, value }))"
      /></label>
      <div v-if="range === 'date'" class="setting">
        起始日期<WorkspaceDate v-model="since" label="起始日期" />
      </div>

      <label class="setting">计入机器人提交<Switch v-model="c.includeBots" /></label>
      <label class="setting">计入合并提交<Switch v-model="c.merges" /></label>
      <label class="setting"><span>按补丁指纹智能去重<small>默认按项目和提交哈希去重。启用后会调整统计结果。</small></span><Switch v-model="c.smart" aria-label="按补丁指纹智能去重" /></label>
      <div class="setting">
        <label for="bots">机器人名称或邮箱规则</label>
        <Button variant="link" @click="c.bots = defaults.bots">
          恢复默认机器人规则
        </Button>
      </div>
      <Textarea id="bots" v-model="c.bots" rows="4" />
    </section>
    <section class="panel stack">
      <h2>文件过滤</h2>
      <p class="muted">
        每行一个排除规则。使用 * 匹配文件名，** 匹配多级目录。项目还可以单独追加规则。
      </p>
      <div class="setting">
        <label for="ignore">全局排除列表</label>
        <Button variant="link" @click="c.ignore = defaults.ignore">
          恢复默认文件规则
        </Button>
      </div>
      <Textarea id="ignore" v-model="c.ignore" rows="9" />
    </section>
    <CommitRules />
  </div>
</template>
