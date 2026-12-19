<script setup lang="ts">
import { refDebounced } from '@vueuse/core';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { computed, nextTick, onMounted, ref, toRef, watch } from 'vue';
import { parseFrontmatter } from './codemirror/frontmatter';
import FrontmatterBar from './FrontmatterBar.vue';
import { renderMermaid } from './mermaid';
import { useResolvedDark } from './pierreWorker';

const props = withDefaults(defineProps<{
  content: string
  variant?: 'full' | 'compact'
  projectId?: string
  currentFilePath?: string
}>(), {
  variant: 'full',
});

const emit = defineEmits<{ openFileLink: [href: string] }>();

const containerRef = ref<HTMLElement>();
const isDark = useResolvedDark();
// Split view feeds every keystroke; re-rendering Mermaid and Shiki per key would flicker.
const content = refDebounced(toRef(props, 'content'), 150);

const parsed = computed(() => {
  if (props.variant !== 'full')
    return { entries: [], body: content.value };
  const fm = parseFrontmatter(content.value);
  return fm ? { entries: fm.entries, body: fm.body } : { entries: [], body: content.value };
});

function resolveImageUrl(href: string): string {
  if (/^(?:https?:\/\/|data:image\/)/i.test(href) || !props.projectId)
    return href;
  const dir = props.currentFilePath?.includes('/')
    ? props.currentFilePath.slice(0, props.currentFilePath.lastIndexOf('/'))
    : '';
  const combined = href.startsWith('/') ? href.slice(1) : (dir ? `${dir}/${href}` : href);
  const parts: string[] = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.')
      continue;
    if (seg === '..') {
      if (!parts.length)
        return href;
      parts.pop();
    }
    else {
      parts.push(seg);
    }
  }
  return `/api/projects/${encodeURIComponent(props.projectId)}/workspace/files/raw?path=${encodeURIComponent(parts.join('/'))}`;
}

const html = computed(() => {
  const renderer = new marked.Renderer();
  renderer.image = ({ href, title, text }) => {
    const src = resolveImageUrl(href || '');
    const t = title ? ` title="${title.replaceAll('"', '&quot;')}"` : '';
    const a = (text || '').replaceAll('"', '&quot;');
    return `<img src="${src}" alt="${a}"${t} loading="lazy" />`;
  };
  renderer.link = ({ href, title, text }) => {
    const safeHref = (href || '').replaceAll('"', '&quot;');
    const t = title ? ` title="${title.replaceAll('"', '&quot;')}"` : '';
    return `<a href="${safeHref}"${t} rel="noopener noreferrer">${text}</a>`;
  };
  renderer.code = ({ text, lang }) => {
    const language = (lang || '').trim().split(/\s+/, 1)[0];
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    if (language === 'mermaid')
      return `<div class="md-mermaid-slot" data-mermaid="${encodeURIComponent(text)}"><pre><code>${escaped}</code></pre></div>`;
    return `<div class="md-code-block" data-lang="${language}"><div class="md-code-head"><span>${language || 'text'}</span><button type="button" class="md-code-copy">复制</button></div><pre><code class="language-${language}">${escaped}</code></pre></div>`;
  };

  const raw = marked.parse(parsed.value.body, { async: false, gfm: true, breaks: props.variant === 'compact', renderer }) as string;
  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ['data-lang', 'data-mermaid', 'rel', 'loading', 'type', 'disabled', 'checked'],
  });
});

let enhanceSeq = 0;

async function enhanceDom() {
  await nextTick();
  const root = containerRef.value;
  if (!root)
    return;
  const seq = ++enhanceSeq;

  // Mark consecutive CJK paragraphs for tight Chinese typography
  root.querySelectorAll('p').forEach((p) => {
    if (/[\u4E00-\u9FFF]/.test(p.textContent || ''))
      p.setAttribute('data-markdown-han-text', '');
  });

  // Render Mermaid blocks lazily
  const mermaidSlots = [...root.querySelectorAll<HTMLElement>('.md-mermaid-slot[data-mermaid]')];
  if (mermaidSlots.length) {
    for (const slot of mermaidSlots) {
      if (seq !== enhanceSeq)
        return;
      try {
        const out = await renderMermaid(decodeURIComponent(slot.dataset.mermaid || ''), isDark.value);
        if (seq === enhanceSeq)
          slot.innerHTML = out;
      }
      catch {}
    }
  }

  // Highlight code blocks lazily via Shiki
  const codeBlocks = [...root.querySelectorAll<HTMLElement>('.md-code-block[data-lang]')].filter(
    el => el.dataset.lang && el.dataset.lang !== 'text' && el.dataset.lang !== 'mermaid',
  );
  if (codeBlocks.length) {
    try {
      const { codeToHtml } = await import('shiki');
      const theme = isDark.value ? 'github-dark' : 'github-light';
      for (const block of codeBlocks) {
        if (seq !== enhanceSeq)
          return;
        const lang = block.dataset.lang || 'text';
        const codeEl = block.querySelector('pre code');
        const text = codeEl?.textContent ?? '';
        if (!text)
          continue;
        try {
          const highlighted = await codeToHtml(text, { lang, theme });
          if (seq !== enhanceSeq)
            return;
          const pre = block.querySelector('pre');
          if (pre) {
            const temp = document.createElement('div');
            temp.innerHTML = highlighted;
            const nextPre = temp.querySelector('pre');
            if (nextPre)
              pre.replaceWith(nextPre);
          }
        }
        catch {}
      }
    }
    catch {}
  }
}

function onClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (!target)
    return;
  const copyBtn = target.closest<HTMLButtonElement>('.md-code-copy');
  if (copyBtn) {
    const code = copyBtn.closest('.md-code-block')?.querySelector('pre')?.textContent ?? '';
    void navigator.clipboard.writeText(code).then(() => {
      copyBtn.textContent = '已复制';
      setTimeout(() => {
        copyBtn.textContent = '复制';
      }, 1400);
    });
    return;
  }
  const anchor = target.closest<HTMLAnchorElement>('a[href]');
  if (!anchor)
    return;
  const href = anchor.getAttribute('href') || '';
  if (!href)
    return;
  if (/^(?:https?:\/\/|mailto:)/i.test(href)) {
    event.preventDefault();
    window.open(href, '_blank', 'noopener,noreferrer');
    return;
  }
  event.preventDefault();
  emit('openFileLink', href);
}

onMounted(() => void enhanceDom());
watch([html, isDark], () => void enhanceDom());
</script>

<template>
  <div
    ref="containerRef"
    class="md-readonly"
    :class="`variant-${variant}`"
    @click="onClick"
  >
    <FrontmatterBar v-if="variant === 'full' && parsed.entries.length" :entries="parsed.entries" />
    <div class="md-prose" v-html="html" />
  </div>
</template>

<style scoped>
.md-readonly.variant-full {
  padding: 20px 28px 48px;
  max-width: 56rem;
  margin-inline: auto;
}
.md-readonly.variant-full .md-prose > :not(.md-code-block):not(table):not(.md-mermaid-slot) {
  max-width: 48rem;
}
.md-readonly.variant-compact {
  padding: 0;
}
.md-prose {
  color: var(--color-text);
  font-size: var(--text-page-body);
  font-weight: var(--font-ui-weight);
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.variant-compact .md-prose {
  font-size: var(--text-base);
  line-height: 1.65;
}
.md-prose :deep(h1) {
  font-size: var(--text-heading-lg);
  font-weight: var(--font-weight-semibold);
  margin: 20px 0 10px;
}
.md-prose :deep(h2) {
  font-size: var(--text-heading-md);
  font-weight: var(--font-weight-semibold);
  margin: 18px 0 8px;
}
.md-prose :deep(h3) {
  font-size: 16px;
  font-weight: var(--font-weight-semibold);
  margin: 14px 0 6px;
}
.md-prose :deep(p) {
  margin: 0 0 10px;
  font-size: inherit;
}
.md-prose :deep(p[data-markdown-han-text] + p[data-markdown-han-text]) {
  margin-top: -4px;
}
.variant-compact .md-prose :deep(p:last-child) {
  margin-bottom: 0;
}
.md-prose :deep(a) {
  color: var(--color-text-info);
  text-decoration: underline;
  cursor: pointer;
}
.md-prose :deep(blockquote) {
  margin: 10px 0;
  border-inline-start: 3px solid var(--color-border-strong);
  padding-inline-start: 24px;
  color: var(--color-text-secondary);
}
.variant-compact .md-prose :deep(blockquote) {
  padding-inline-start: 12px;
  margin: 6px 0;
}
.md-prose :deep(ul),
.md-prose :deep(ol) {
  margin: 6px 0 10px;
  padding-inline-start: 22px;
}
.md-prose :deep(li) {
  margin: 2px 0;
}
.md-prose :deep(:not(pre) > code) {
  font-family: var(--font-mono);
  font-size: 0.88em;
  background: var(--color-codex-editor-inline-code-background);
  color: var(--color-codex-editor-inline-code-foreground);
  border-radius: var(--radius-xs);
  padding: 2px 5px;
}
.md-prose :deep(.md-code-block) {
  margin: 12px 0;
  border-radius: var(--radius-lg);
  border: var(--border-hairline-width) solid var(--color-border);
  background: var(--codeblock-background-color);
  overflow: hidden;
}
.md-prose :deep(.md-code-head) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  border-bottom: var(--border-hairline-width) solid var(--color-border-subtle);
  font-size: 11px;
  color: var(--color-text-secondary);
}
.md-prose :deep(.md-code-copy) {
  border: 0;
  background: transparent;
  min-height: 22px;
  padding: 2px 8px;
  font-size: 11px;
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
}
.md-prose :deep(.md-code-copy:hover) {
  background: var(--color-background-secondary-ghost-hover);
  color: var(--color-text);
}
.md-prose :deep(.md-code-block pre) {
  margin: 0;
  padding: 12px 14px;
  overflow-x: auto;
  background: transparent !important;
  font-size: var(--font-code-size);
  line-height: 1.75;
}
.md-prose :deep(table) {
  margin: 12px 0;
  width: 100%;
}
.md-prose :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-md);
}
.md-prose :deep(hr) {
  border: 0;
  border-top: var(--border-hairline-width) solid var(--color-border-strong);
  margin: 16px 0;
}
.md-prose :deep(.md-mermaid-slot) {
  margin: 12px 0;
  padding: 14px;
  border-radius: var(--radius-lg);
  border: var(--border-hairline-width) solid var(--color-border);
  background: var(--codeblock-background-color);
  display: flex;
  justify-content: center;
  overflow-x: auto;
}
</style>
