<script setup lang="ts">
import { Globe, Plus, Terminal, Trash2 } from 'lucide-vue-next';
import { computed } from 'vue';
import { Button, Input, SelectField } from '@/components/ui';
import CountField from '@/components/ui/CountField.vue';
import SuggestionInput from '@/components/ui/SuggestionInput.vue';
import { useAiWorkspace } from '../composables/useAiWorkspace';

const assignments = {
  provider: '报告生成',
  promptProvider: '提示词与风格',
  fallback: '授权备用报告服务',
} as const;
const {
  job,
  run,
  p,
  c,
  current,
  key,
  models,
  detected,

  add,
  state,
  remove,
  persist,
  loadModels,
  saveSettings,
} = useAiWorkspace();
const providerOptions = computed(() =>
  c.value.providers.map(service => ({ label: service.name || service.kind, value: service.id })),
);
</script>

<template>
  <section class="panel catalog">
    <div class="toolbar">
      <h3 class="grow">
        添加模型服务
      </h3>
    </div>
    <div class="sources">
      <Button
        v-for="kind in ['Codex', 'Cursor'] as const"
        :key="kind"
        variant="outline"
        :disabled="!!job"
        @click="add(kind)"
      >
        <Terminal /><span class="grow">{{ kind
        }}<small :class="{ found: detected.includes(kind) }">{{
          detected.includes(kind) ? '本机已检测到' : '本机未检测到'
        }}</small></span><Plus />
      </Button>
      <Button variant="outline" :disabled="!!job" @click="add('API')">
        <Globe /><span class="grow">兼容 API<small>自定义服务地址</small></span><Plus />
      </Button>
    </div>
    <p class="muted">
      本机 Agent 也可能使用远程模型及账号额度。测试连接会保存配置并发起一次请求。
    </p>
  </section>
  <div v-if="p" :key="p.id" class="setup">
    <section class="panel">
      <div class="toolbar">
        <h3 class="grow">
          编辑服务
        </h3>
        <SelectField
          v-model="current"
          aria-label="编辑服务"
          :options="providerOptions"
          placeholder="选择服务"
          :disabled="!!job"
        /><Button
          variant="ghost"
          aria-label="删除服务"
          :disabled="!!job"
          title="删除"
          @click="remove"
        >
          <Trash2 />
        </Button>
      </div>
      <label>名称<Input v-model="p.name" /></label>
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
        <label v-if="p.kind === 'API'">最大输出 Token<Input v-model.number="p.limit" type="number" min="64" /></label>
        <div class="count-setting">
          超时（秒）<CountField v-model="p.timeout" label="超时（秒）" :min="5" :max="900" />
        </div>
      </div>
      <div class="toolbar">
        <Button @click="persist">
          保存服务
        </Button><Button v-if="p.kind === 'API'" variant="outline" @click="loadModels">
          获取模型
        </Button><Button variant="outline" :disabled="!!job" @click="run('连接')">
          测试连接
        </Button>
      </div>
    </section>
    <section class="panel">
      <h3>任务分配</h3>
      <label v-for="(title, field) in assignments" :key="field">{{ title }}
        <SelectField
          v-model="c[field]"
          :options="[
            { value: '', label: field === 'promptProvider' ? '跟随报告服务' : '未启用' },
            ...providerOptions,
          ]"
          :aria-label="title"
        /></label>
      <p class="muted">
        选择备用服务即授权在主服务失败后将相同输入发送给它。预算耗尽时保留普通报告。
      </p>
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
      <Button variant="outline" @click="saveSettings">
        保存分配
      </Button>
    </section>
  </div>
</template>

<style scoped>
.sources {
  display: grid;
  gap: 0;
}
div.sources > button {
  width: 100%;
  height: 61px;
  text-align: left;
  gap: 12px;
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  padding: 8px 10px;
  transition: background 0.11s;
}
div.sources > button:hover {
  background: var(--side);
  border-color: var(--line);
}
.sources button :deep(svg:first-child) {
  width: 32px;
  height: 32px;
  padding: 7px;
  background: var(--accent);
  border-radius: 8px;
  color: var(--blue);
}
.sources button:nth-child(2) :deep(svg:first-child) {
  background: var(--soft);
  color: var(--sub);
}
.sources button:last-child :deep(svg:first-child) {
  background: color-mix(in srgb, var(--green) 10%, transparent);
  color: var(--green);
}
.sources small {
  display: block;
  font-size: 12px;
  color: var(--sub);
  margin-top: 2px;
}
.sources .found {
  color: var(--green);
}
.sources button:hover :deep(svg:last-child) {
  color: var(--blue);
  transform: scale(1.12);
}
.setup {
  display: grid;
  gap: 22px;
  min-width: 0;
  animation: rise 170ms var(--ease-out);
}
.count-setting {
  display: grid;
  gap: 7px;
  font-size: 13px;
}
:root[data-density='compact'] .sources > button {
  height: 52px;
}
</style>
