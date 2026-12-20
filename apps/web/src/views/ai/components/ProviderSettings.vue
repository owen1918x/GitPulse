<script setup lang="ts">
import { Globe, Plus, Terminal, Trash2 } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { Button, Input, SelectField } from '@/components/ui';
import CountField from '@/components/ui/CountField.vue';
import Disclosure from '@/components/ui/Disclosure.vue';
import SuggestionInput from '@/components/ui/SuggestionInput.vue';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const assignments = {
  provider: '报告生成',
  promptProvider: '模板与风格',
  fallback: '授权备用报告服务',
} as const;
const {
  job,
  testConnection,
  p,
  c,
  current,
  switchProvider,
  key,
  models,
  detected,
  add,
  state,
  remove,
  persist,
  loadModels,
  saveAssignments,
  assignmentsDirty,
} = useAiWorkspace();
const providerOptions = computed(() =>
  c.value.providers.map(service => ({ label: service.name || service.kind, value: service.id })),
);
const assignmentOptions = computed(() => c.value.providers.map(service => ({
  label: service.name || service.kind,
  value: service.id,
  disabled: service.kind === 'Cursor',
  description: service.kind === 'Cursor' ? '当前版本不支持调用' : undefined,
})));
const unavailable = computed(() => assignmentOptions.value.some(option =>
  option.disabled && [c.value.provider, c.value.promptProvider, c.value.fallback].includes(option.value),
));
const adding = ref(!p.value);
watch(current, () => {
  adding.value = !p.value;
});
</script>

<template>
  <section v-if="adding || !p" class="panel catalog">
    <div class="toolbar">
      <h3 class="grow">
        添加模型服务
      </h3>
      <Button
        v-if="p"
        variant="outline"
        :aria-expanded="adding"
        :disabled="!!job"
        @click="adding = !adding"
      >
        收起
      </Button>
    </div>
    <div class="sources">
      <Button variant="outline" :disabled="!!job" @click="add('API')">
        <Globe /><span class="grow">兼容 API<small>OpenAI 兼容接口，可连接本地模型</small></span><Plus />
      </Button>
      <Button
        v-for="kind in ['Codex', 'Cursor'] as const"
        :key="kind"
        variant="outline"
        :disabled="!!job"
        @click="add(kind)"
      >
        <Terminal /><span class="grow">{{ kind
        }}<small :class="{ found: kind === 'Codex' && detected.includes(kind) }">{{
          kind === 'Cursor'
            ? '当前版本不支持调用'
            : detected.includes(kind)
              ? '已检测到本机 Agent'
              : '未检测到本机 Agent'
        }}</small></span><Plus />
      </Button>
    </div>
    <p class="muted">
      本机 Agent 可能使用远程模型和账号额度。
    </p>
  </section>
  <div v-if="p" :key="p.id" class="setup">
    <section class="panel">
      <div class="toolbar">
        <h3 class="grow">
          编辑服务
        </h3>
        <SelectField
          :model-value="current"
          aria-label="编辑服务"
          :options="providerOptions"
          placeholder="选择服务"
          :disabled="!!job"
          @update:model-value="switchProvider"
        /><Button
          variant="ghost" uniform
          aria-label="删除服务"
          :disabled="!!job"
          title="删除"
          @click="remove"
        >
          <Trash2 />
        </Button>
        <Button v-if="!adding" variant="outline" :disabled="!!job" @click="adding = true">
          <Plus />添加服务
        </Button>
      </div>
      <label>服务名称<Input v-model="p.name" /></label>
      <label>{{ p.kind === 'API' ? 'Base URL' : '可执行文件路径，留空自动检测'
      }}<Input
        v-model="p.url"
        :placeholder="p.kind === 'API' ? 'https://example.com/v1' : '自动检测'"
      /></label>
      <label v-if="p.kind === 'API'">API Key<Input
        v-model="key"
        type="password"
        autocomplete="new-password"
        :placeholder="
          state.keys.includes(p.id) ? '留空保留本机凭证' : '可留空，使用系统凭据保护'
        "
      /></label>
      <p v-else class="muted">
        {{
          p.kind === 'Cursor'
            ? '当前 ask 模式无法保证文件读取边界，已停用调用。'
            : '复用 Codex 登录，在临时目录以只读模式运行，禁用命令和应用。模型与等级请按本机版本填写。'
        }}
      </p>
      <div class="grid2">
        <label>模型名称<SuggestionInput
          v-model="p.model"
          :options="models"
          :placeholder="p.kind === 'API' ? '请输入模型 ID' : 'CLI 默认模型'"
        /></label>
        <div v-if="p.kind === 'API'" class="count-setting">
          <label>最大输出 Token<Input v-model.number="p.limit" type="number" min="64" max="128000" /></label>
        </div>
      </div>
      <Disclosure>
        <template #title>
          高级参数
        </template>
        <div class="grid2">
          <label>推理等级<SelectField
            v-model="p.effort"
            aria-label="推理等级"
            :options="[
              { value: '', label: '默认' },
              ...['minimal', 'low', 'medium', 'high', 'xhigh'].map(value => ({
                value,
                label: value,
              })),
            ]"
          /></label>
          <div v-if="p.kind === 'API'" class="count-setting">
            Temperature<CountField
              v-model="p.temperature"
              label="Temperature"
              :min="0"
              :max="2"
              :step="0.1"
            />
          </div>

          <div class="count-setting">
            超时（秒）<CountField v-model="p.timeout" label="超时（秒）" :min="5" :max="900" />
          </div>
        </div>
      </Disclosure>
      <div class="toolbar">
        <Button v-if="p.kind === 'API'" variant="outline" :disabled="!!job" @click="loadModels">
          获取模型
        </Button>
        <Button variant="outline" :disabled="!!job || p.kind === 'Cursor'" @click="testConnection">
          测试连接
        </Button>
        <span class="grow muted">{{ p.kind === 'Cursor' ? '' : '用当前填写的内容发起请求，不会保存' }}</span>
        <Button :disabled="!!job" @click="persist">
          保存服务
        </Button>
      </div>
    </section>
    <section class="panel" aria-labelledby="task-assignment">
      <div class="toolbar">
        <h3 id="task-assignment" class="grow">
          任务分配
        </h3>
        <small class="muted">对所有服务生效</small>
      </div>
      <p v-if="unavailable" role="status">
        Cursor 当前不可调用。请更换已分配的服务，或取消分配。
      </p>
      <div class="assignments">
        <label v-for="(title, field) in assignments" :key="field">{{ title }}
          <SelectField
            v-model="c[field]"
            :options="[
              { value: '', label: field === 'promptProvider' ? '跟随报告服务' : '未启用' },
              ...assignmentOptions,
            ]"
            :aria-label="title"
          /></label>
      </div>
      <p class="muted">
        选择备用服务即授权在主服务失败后将相同输入发送给它。预算耗尽时保留普通报告。
      </p>
      <div class="grid2">
        <div class="count-setting">
          单次报告最多调用次数<CountField
            v-model="c.budget"
            label="单次报告最多调用次数"
            :min="1"
            :max="100"
          />
        </div>
        <div class="count-setting">
          并发请求上限<CountField v-model="c.aiLimit" label="并发请求上限" :min="1" :max="5" />
        </div>
      </div>
      <div class="toolbar end">
        <Button :disabled="!!job || !assignmentsDirty" @click="saveAssignments">
          保存任务分配
        </Button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.setup :deep(:is(input, button, [role='combobox'])) {
  scroll-margin-block: 70px;
}

.sources,
.setup,
.count-setting,
.assignments {
  display: grid;
  min-width: 0;
  gap: 16px;
}
.sources,
.setup {
  grid-template-columns: minmax(0, 1fr);
}
.sources {
  gap: 0;
}
div.sources > button {
  width: 100%;
  min-height: 64px;
  text-align: left;
  height: auto;
  gap: 14px;
  background: transparent;
  border: 0;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
  border-radius: 0;
  box-shadow: none;
  padding: 10px 8px;
}
div.sources > button:hover {
  background: var(--soft);
}
.sources small {
  display: block;
  font-size: 12px;
  color: var(--sub);
  margin-top: 2px;
  white-space: normal;
}
.sources .found {
  color: var(--green);
}
.sources svg {
  color: var(--sub);
}
.sources button:hover svg:last-child {
  color: var(--app-color-icon-primary);
}
.count-setting {
  gap: 7px;
  font-size: 13px;
}
.assignments {
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
}
.setup .toolbar > [role='combobox'] {
  max-width: min(56%, 340px);
}
.toolbar.end {
  justify-content: flex-end;
}
.toolbar > .muted {
  font-size: 12px;
}
:root[data-density='compact'] .sources > button {
  min-height: 52px;
}
</style>
