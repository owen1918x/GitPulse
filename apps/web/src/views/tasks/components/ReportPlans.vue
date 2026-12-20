<script setup lang="ts">
import { defaultPeople, templateFor } from '@gitpulse/shared';
import { nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Button, Input, SelectField, Switch } from '@/components/ui';
import TimePicker from '@/components/ui/time-picker/TimePicker.vue';
import ScopeFields from '@/views/dashboard/components/ScopeFields.vue';
import { usePreferences } from '@/views/settings/composables/usePreferences';

const { c } = usePreferences();
const active = ref('');
const route = useRoute();
const router = useRouter();
watch(() => route.query.plan, async (id) => {
  if (typeof id !== 'string' || !c.value.plans.some(p => p.id === id))
    return;
  active.value = id;
  await nextTick();
  if (route.query.plan !== id)
    return;
  const query = { ...route.query };
  delete query.plan;
  await router.replace({ query });
  const button = document.getElementById(`plan-${id}`)?.querySelector('button');
  button?.focus({ preventScroll: true });
  button?.scrollIntoView({ block: 'center' });
}, { immediate: true });
const authorize = () => crypto.randomUUID();
function add() {
  const id = crypto.randomUUID();
  const needsIdentity = c.value.defaultScope === 'me' && !c.value.meId;
  c.value.plans.push({ id, name: `工作日报 ${c.value.plans.length + 1}`, enabled: !needsIdentity, time: '18:30', weekdays: true, people: needsIdentity ? ['scope:following'] : defaultPeople(c.value), ids: [], team: '', group: '', tag: '', template: templateFor(c.value, '日报'), ai: false, issue: '' });
  active.value = id;
}
</script>

<template>
  <section class="plans">
    <div class="toolbar">
      <h2 class="grow">
        独立报告计划
      </h2><Button variant="outline" @click="add">
        添加计划
      </Button>
    </div>
    <p v-if="!c.plans.length">
      为不同团队或项目分别安排日报。每份报告发送前均需审核。
    </p>
    <article v-for="(p, i) in c.plans" :id="`plan-${p.id}`" :key="p.id">
      <div class="toolbar">
        <Button class="grow title" variant="ghost" :aria-expanded="active === p.id" @click="active = active === p.id ? '' : p.id">
          {{ p.name || '未命名计划' }}
        </Button>
        <small>{{ p.weekdays ? '工作日' : '每天' }} · {{ p.time }}</small><Switch v-model="p.enabled" :aria-label="`启用${p.name}`" />
      </div>
      <p v-if="p.issue" class="danger">
        {{ p.issue }}
      </p>
      <div v-if="active === p.id" class="stack fields">
        <label class="toolbar">名称<Input v-model="p.name" aria-label="计划名称" maxlength="100" /></label>
        <div class="toolbar">
          <SelectField :model-value="p.weekdays ? '工作日' : '每天'" aria-label="执行日期" :options="['工作日', '每天']" @update:model-value="v => p.weekdays = v === '工作日'" />
          <TimePicker v-model="p.time" label="计划时间" required />
          <SelectField v-model="p.template" aria-label="报告模板" :options="c.templates.map(t => t.name)" />
        </div>
        <small v-if="!p.enabled">请确认人员和项目范围后再启用计划。</small>
        <ScopeFields :filter="p" />
        <label class="toolbar"><Switch v-model="p.ai" aria-label="按计划生成 AI 总结" />使用 AI 总结</label>
        <small v-if="p.ai">仅使用已授权的项目与人员范围。范围扩大后先生成本地报告。</small>
        <div class="toolbar">
          <Button variant="link" @click="c.plans.splice(i, 1)">
            移除计划
          </Button>
          <span class="grow" />
          <Button v-if="p.ai || p.issue" variant="outline" @click="p.issue = '';p.enabled = true;p.authorization = authorize()">
            重新确认范围
          </Button>
          <Button variant="outline" @click="active = ''">
            收起
          </Button>
        </div>
      </div>
    </article>
  </section>
</template>

<style scoped>
.plans {
  border-top: var(--hairline) solid var(--color-border);
  margin-top: 22px;
  padding-top: 22px;
}
.plans h2 {
  font-size: 15px;
  font-weight: 600;
}
.plans p,
.plans small {
  color: var(--sub);
  font-size: 12px;
}
.plans p {
  margin-top: 10px;
}
.plans .danger {
  color: var(--caution);
}
article {
  border-top: var(--hairline) solid var(--color-border);
  margin-top: 12px;
  padding-top: 10px;
}
.title {
  justify-content: flex-start;
  overflow: hidden;
}
.fields {
  padding: 12px 0;
}
.fields label {
  white-space: nowrap;
}
.fields .toolbar {
  flex-wrap: wrap;
}
.fields input {
  max-width: 320px;
}
</style>
