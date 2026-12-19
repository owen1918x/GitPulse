<script setup lang="ts">
import { Download, Upload } from 'lucide-vue-next';
import { Button } from '@/components/ui';
import { useTransfer } from '../composables/useTransfer';

const { download, upload, readFile, apply, staging, busy } = useTransfer();
</script>

<template>
  <section class="panel stack">
    <h2>配置迁移</h2>
    <small>项目配置包含本机路径和业务描述，报告模板只包含最新文本。请妥善保管导出的 JSON 文件。</small>
    <div class="toolbar">
      <Button variant="outline" @click="download('项目')">
        <Download />导出项目配置
      </Button>
      <Button variant="outline" @click="download('报告模板')">
        <Download />导出报告模板
      </Button>
      <Button variant="outline" :disabled="busy" @click="upload?.click()">
        <Upload />导入配置
      </Button>
      <input ref="upload" type="file" hidden accept=".json" @change="readFile">
    </div>
    <div v-if="staging" class="preview">
      <strong>预览 · {{ staging.projects.length }} 个项目，{{ staging.templates.length }} 个模板</strong>
      <p class="muted">
        确认后仅读取可信本地项目路径。新项目默认停用，关闭同步和
        AI。已有项目和同名模板会跳过，默认模型、模板、Slack 和自动化设置保持不变。
      </p>
      <pre class="scroll copies">{{ JSON.stringify(staging, null, 2) }}</pre>
      <div class="toolbar">
        <Button variant="default" :disabled="busy" @click="apply">
          确认导入
        </Button><Button variant="outline" @click="staging = undefined">
          取消
        </Button>
      </div>
    </div>
  </section>
</template>
