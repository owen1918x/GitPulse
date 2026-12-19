<script setup lang="ts">
defineProps<{ template: string, style: string, rules: string, templateNote?: string }>();
</script>

<template>
  <ol class="blocks">
    <li>
      <strong>写作要求 · 本模板{{ templateNote ? `，${templateNote}` : '' }}</strong>
      <pre v-if="template.trim()">{{ template }}</pre>
      <p v-else class="muted">
        未填写
      </p>
    </li>
    <li>
      <strong>写作偏好 · 所有模板共用</strong>
      <pre v-if="style.trim()">{{ style }}</pre>
      <p v-else class="muted">
        未填写
      </p>
    </li>
    <li>
      <strong>统一写作规则 · 自动附上</strong>
      <pre>{{ rules }}</pre>
    </li>
    <li>
      <strong>统计材料 · 自动附上</strong>
      <slot />
    </li>
  </ol>
</template>

<style scoped>
.blocks {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.blocks li {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.blocks strong {
  font-size: 12px;
  font-weight: 550;
  color: var(--sub);
}
.blocks p {
  margin: 0;
}
</style>
