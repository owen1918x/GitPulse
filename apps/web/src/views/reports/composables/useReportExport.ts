import type { Report } from '@gitpulse/shared';
import type { Ref } from 'vue';
import { diffLines } from 'diff';

import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { computed, ref } from 'vue';
import { postBlob } from '@/api/http';
import { useApp } from '@/client';

interface ExportContext {
  body: Ref<string>
  manual: Ref<string>
  compare: Ref<string>
  versions: Ref<Report[]>
  current: Ref<Report | undefined>
  run: (fn: () => Promise<void>) => Promise<void>
}
export function useReportExport({ body, manual, compare, versions, current, run }: ExportContext) {
  const { notify } = useApp();
  const file = ref('md');
  const markdown = computed(() => [body.value, manual.value].filter(Boolean).join('\n\n'));
  const html = computed(() =>
    DOMPurify.sanitize(marked.parse(markdown.value, { async: false }) as string, {
      ALLOWED_TAGS: [
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'strong',
        'em',
        'del',
        'p',
        'hr',
        'br',
        'blockquote',
        'ul',
        'ol',
        'li',
        'pre',
        'code',
        'table',
        'thead',
        'th',
        'tr',
        'td',
        'tbody',
      ],
      ALLOWED_ATTR: [],
    }),
  );
  const diff = computed(() => {
    const r = versions.value.find(v => v.id === compare.value);
    return diffLines(r ? [r.body, r.manual].filter(Boolean).join('\n\n') : '', markdown.value);
  });
  function copy(plain = false) {
    run(async () => {
      const node = document.createElement('div');
      node.innerHTML = html.value;
      node.querySelectorAll('p,li,h1,h2,h3,h4,br,tr').forEach(n => n.append('\n'));
      await navigator.clipboard.writeText(plain ? node.textContent?.trim() || '' : markdown.value);
      notify('已复制');
    });
  }
  async function download() {
    const r = current.value;
    if (!r)
      return;
    const format = file.value;
    if (format === 'pdf') {
      const frame = document.createElement('iframe');
      frame.hidden = true;
      frame.onload = () => {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        setTimeout(() => frame.remove(), 60000);
      };
      frame.srcdoc = `<meta charset="utf-8"><style>body{font:14px/1.8 sans-serif;overflow-wrap:anywhere}pre{white-space:pre-wrap}h1{font-size:22px}h2{font-size:18px}table,td,th{border:1px solid #aaa;border-collapse:collapse;padding:5px}</style>${
        html.value
      }`;
      document.body.append(frame);
      return;
    }
    await run(async () => {
      const blob = await postBlob('/reports/export', { id: r.id, format });
      const el = document.createElement('a');
      el.href = URL.createObjectURL(blob);
      el.download = `${r.title} V${r.version}.${format}`;
      el.click();
      setTimeout(() => URL.revokeObjectURL(el.href), 30000);
    });
  }

  return { copy, download, file, html, diff };
}
