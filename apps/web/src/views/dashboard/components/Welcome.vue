<script setup lang="ts">
import { ArrowRight, CheckCircle2, FolderPlus, TerminalSquare, X } from 'lucide-vue-next';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Button } from '@/components/ui';
import { openQuick } from '@/layouts/desktop';

const { state, save } = useApp();
const router = useRouter();
const saving = ref(false);
async function dismissReview(open: boolean) {
  if (saving.value)
    return;
  saving.value = true;
  state.config.reviewPeople = false;
  try {
    await save();
  }
  catch (error) {
    state.config.reviewPeople = true;
    throw error;
  }
  finally {
    saving.value = false;
  }
  if (open)
    await router.push('/people');
}
const guide = ref(false);
const steps = [
  ['添加代码仓库', '/projects?scan=1', '选择目录并预览项目'],
  ['确认个人身份', '/people', '合并邮箱并标记本人'],
  ['统计偏好', '/settings', '设置分支、时区与过滤规则'],
  ['AI 服务', '/ai', '可选，配置模型和权限'],
  ['定时报告', '/tasks', '可选，设置自动生成时间'],
];
async function finish() {
  state.config.onboard = true;
  await save();
}
</script>

<template>
  <section v-if="state.config.reviewPeople" class="welcome">
    <Button variant="ghost" uniform class="close" aria-label="关闭人员整理引导" @click="dismissReview(false)">
      <X />
    </Button>
    <div class="copy">
      <h2>升级后，请核对人员身份</h2>
      <p>
        同名邮箱已分开保留。请确认本人、合并自己的其他邮箱，并选择要关注的人员。
        <template v-if="state.config.defaultScope === 'unresolved'">
          原本人身份无法确定，请重新标记本人并检查定时日报设置。
        </template>
      </p>
      <div class="toolbar">
        <Button @click="dismissReview(true)">
          整理人员<ArrowRight />
        </Button>
      </div>
    </div>
  </section>
  <section v-else-if="!state.config.onboard && (!state.projects.length || (!state.config.me && !state.config.meId))" class="welcome">
    <Button variant="ghost" uniform class="close" title="结束引导" @click="finish">
      <X />
    </Button>
    <div class="copy">
      <h2>{{ state.projects.length ? '继续设置你的工作空间' : '从最近的工作开始' }}</h2>
      <p>
        {{
          state.projects.length
            ? '确认本人身份后回顾最近工作。统计偏好、AI 和定时报告可以稍后设置。'
            : '选择目录并勾选项目，或先记录一次排查、评审或沟通。'
        }}
      </p>
      <div class="toolbar">
        <router-link v-if="!state.projects.length" class="btn primary" to="/projects?scan=1"><FolderPlus />添加项目</router-link>
        <router-link v-else class="btn primary" to="/people">确认个人身份<ArrowRight /></router-link>
        <Button variant="outline" @click="openQuick()">
          先记一笔
        </Button>
        <Button variant="link" @click="guide = !guide">
          {{ guide ? '收起' : '设置指南' }}<ArrowRight />
        </Button>
      </div>
    </div>
  </section>
  <div v-if="guide && !state.config.onboard" class="panel stack">
    <div class="toolbar">
      <TerminalSquare :size="17" />{{ state.git || '未找到 Git' }} ·
      {{ state.agents.join('、') || '未检测到本机 Agent' }}
      <div class="grow" />
      <Button variant="outline" @click="finish">
        完成引导
      </Button>
    </div>
    <router-link v-for="([name, url, desc], i) in steps" :key="name" class="toolbar" :to="url"><CheckCircle2
      v-if="
        [
          state.projects.length,
          state.config.me,
          state.config.onboard,
          state.config.provider,
          state.config.auto,
        ][i]
      "
      :size="17"
      color="var(--green)"
    /><span v-else class="pill">{{ i + 1 }}</span>{{ name }}<small>{{ desc }}</small><ArrowRight :size="16" /></router-link>
  </div>
</template>

<style scoped>
.welcome {
  padding: 16px 18px;
  background: var(--side);
  border: var(--hairline) solid var(--color-border);
  border-radius: var(--radius-lg);
  display: flex;
  align-items: center;
  gap: 14px;
}
.close {
  order: 1;
}
.copy {
  display: grid;
  grid-template-columns: 1fr auto;
  flex: 1;
  gap: 4px 10px;
}
.copy p {
  font-size: 13px;
  color: var(--sub);
}
.copy .toolbar {
  grid-column: 2;
  grid-row: 1/3;
  flex-wrap: wrap;
}
@container (max-width: 760px) {
  .copy {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
}
</style>
