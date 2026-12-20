<script setup lang="ts">
import type { Note } from '@gitpulse/shared';
import { FolderGit2, Pencil, Trash2 } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import MarkdownReadonlyView from '@/components/editor/MarkdownReadonlyView.vue';
import { Button } from '@/components/ui';

const props = defineProps<{ note: Note, project: string, disabled: boolean, active: boolean }>();
defineEmits<{ edit: [], remove: [] }>();
const expanded = ref(false);
const preview = computed(() => {
  const text = props.note.text;
  if (text.length <= 280 && text.split('\n', 6).length <= 5)
    return text;
  return Array.from(text.split('\n', 5).join('\n')).slice(0, 280).join('').trimEnd();
});
</script>

<template>
  <article :class="{ active }">
    <time :datetime="`${note.date}T${note.time}`">{{ note.time }}</time>
    <div class="body">
      <MarkdownReadonlyView
        variant="compact"
        :content="expanded || preview === note.text ? note.text : `${preview}…`"
      />
      <div class="meta">
        <span class="category ellipsis" :title="note.category">{{ note.category }}</span>
        <span v-if="project" class="project" :title="project">
          <FolderGit2 :size="13" /><span class="ellipsis">{{ project }}</span>
        </span>
        <Button v-if="preview !== note.text" variant="link" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ expanded ? '收起' : '展开全文' }}
        </Button>
      </div>
    </div>
    <div class="actions">
      <Button class="edit-record" variant="ghost" uniform :disabled="disabled" aria-label="编辑记录" title="编辑记录" @click="$emit('edit')">
        <Pencil :size="14" />
      </Button>
      <Button variant="ghost" uniform aria-label="删除记录" title="删除记录" :disabled="disabled" @click="$emit('remove')">
        <Trash2 :size="14" />
      </Button>
    </div>
  </article>
</template>

<style scoped>
article {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) auto;
  align-items: start;
  gap: 14px;
  padding: 16px 0;
  border-bottom: var(--hairline) solid var(--color-border-subtle);
}
time {
  color: var(--sub);
  font: 13px/25px var(--font-mono);
  text-align: center;
}
article.active time {
  color: var(--blue);
  font-weight: 600;
}
p {
  font-size: 14px;
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 0;
}
.meta,
.actions,
.project {
  display: flex;
  align-items: center;
}
.meta {
  color: var(--sub);
  font-size: 12px;
  margin-top: 5px;
  gap: 14px;
  flex-wrap: wrap;
}
.meta button {
  padding: 0;
  font-size: 12px;
  min-height: 20px;
}
.category {
  max-width: 100%;
}
.project {
  gap: 5px;
  min-width: 0;
  max-width: 100%;
}
.project svg {
  flex-shrink: 0;
}
.actions button {
  width: 28px;
  height: 28px;
  color: var(--sub);
}
.actions button:first-child:hover {
  color: var(--app-color-icon-primary);
}
.actions button:last-child:hover {
  color: var(--red);
}
@media (hover: hover) {
  article:not(:hover, :focus-within, .active) .actions {
    opacity: 0;
  }
}
html[data-density='compact'] article {
  padding-block: 9px;
}
html[data-density='compact'] .meta {
  margin-top: 2px;
}
@container (max-width: 420px) {
  article {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 3px;
  }
  time {
    text-align: left;
  }
  .body {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
</style>
