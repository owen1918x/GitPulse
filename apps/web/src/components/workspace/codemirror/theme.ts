import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

export const markdownHighlightStyle = syntaxHighlighting(
  HighlightStyle.define([
    { tag: t.heading1, class: 'file-editor-heading file-editor-heading-1' },
    { tag: t.heading2, class: 'file-editor-heading file-editor-heading-2' },
    { tag: t.heading3, class: 'file-editor-heading file-editor-heading-3' },
    { tag: [t.heading4, t.heading5, t.heading6], class: 'file-editor-heading file-editor-heading-4' },
    {
      tag: [t.link, t.url],
      color: 'var(--color-text-info)',
      textDecoration: 'underline',
      cursor: 'pointer',
    },
    {
      tag: t.monospace,
      backgroundColor: 'var(--color-codex-editor-inline-code-background)',
      color: 'var(--color-codex-editor-inline-code-foreground)',
      fontFamily: 'var(--font-code-family)',
      borderRadius: '4px',
      padding: '1px 4px',
    },
    { tag: t.quote, color: 'var(--color-text-secondary)' },
    { tag: [t.meta, t.contentSeparator], color: 'var(--color-text-tertiary)' },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strong, fontWeight: '600' },
    { tag: t.strikethrough, textDecoration: 'line-through' },
  ]),
);

const headingSel = ':where(.cm-line:not(.file-editor-pending-heading)) .file-editor-heading';

export function createMarkdownEditorTheme(preset: 'full' | 'compact') {
  const isCompact = preset === 'compact';
  return EditorView.theme({
    '&': {
      height: isCompact ? 'auto' : '100%',
      minHeight: isCompact ? '76px' : '100%',
      backgroundColor: 'transparent',
      color: 'var(--color-text)',
      fontSize: isCompact ? 'var(--text-base)' : 'var(--codex-chat-font-size)',
      fontWeight: 'var(--font-ui-weight)',
      lineHeight: '1.7',
    },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': {
      boxSizing: 'border-box',
      fontFamily: 'var(--font-ui-family)',
      padding: isCompact ? '8px 12px' : '16px var(--padding-toolbar) calc(var(--spacing) * 16)',
      overflow: 'auto',
    },
    '.cm-content': {
      'caretColor': 'var(--color-codex-editor-cursor)',
      'minHeight': isCompact ? '60px' : '100%',
      'minInlineSize': '0',
      'padding': '0',
      '--cm-list-digit': '1ch',
    },
    '.cm-line': { padding: '2px 0' },
    '.cm-activeLine': { backgroundColor: 'transparent' },
    '.cm-cursor': { borderLeftWidth: '2px', borderLeftColor: 'var(--color-codex-editor-cursor)' },
    '.cm-placeholder': { color: 'var(--color-text-tertiary)' },
    '.cm-selectionLayer .cm-selectionBackground': {
      backgroundColor: 'color-mix(in srgb, var(--color-text) 14%, transparent)',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
      backgroundColor: 'color-mix(in srgb, var(--color-text) 14%, transparent)',
    },
    [headingSel]: { color: 'var(--color-text)', fontWeight: '500' },
    [`${headingSel}-1`]: { fontSize: isCompact ? '1.3em' : 'var(--text-heading-lg)', lineHeight: '1.35' },
    [`${headingSel}-2`]: { fontSize: isCompact ? '1.15em' : 'var(--text-heading-md)', lineHeight: '1.4' },
    '.file-editor-heading-3': { fontSize: isCompact ? '1.05em' : 'var(--text-heading-sm)', lineHeight: '1.45' },
    '.file-editor-heading-4': { fontSize: 'var(--codex-chat-font-size)', fontWeight: '600' },
    '.cm-markdown-list-marker': {
      boxSizing: 'border-box',
      display: 'inline-flex',
      inlineSize: 'var(--marker-width)',
      paddingInlineEnd: 'calc(var(--spacing) * 1.5)',
      justifyContent: 'end',
      whiteSpace: 'nowrap',
      marginInlineStart: 'calc(-1 * var(--marker-width))',
      color: 'var(--color-text-secondary)',
    },
    '.cm-markdown-task-checkbox': {
      width: '15px',
      height: '15px',
      minHeight: '0',
      margin: '0 6px 0 0',
      verticalAlign: '-2px',
      cursor: 'pointer',
      accentColor: 'var(--color-background-primary-solid)',
    },
    '.cm-markdown-code-line': {
      boxSizing: 'border-box',
      backgroundColor: 'color-mix(in srgb, var(--color-background-secondary-soft-alpha) 8%, transparent)',
      fontFamily: 'var(--font-code-family)',
      fontSize: 'var(--codex-chat-code-font-size)',
      lineHeight: '1.7',
      paddingInline: 'calc(var(--spacing) * 3)',
    },
    '.cm-markdown-code-line span:not(.cm-searchMatch)': { backgroundColor: 'transparent' },
    '.cm-markdown-code-line-first': {
      position: 'relative',
      borderStartStartRadius: 'var(--radius-lg)',
      borderStartEndRadius: 'var(--radius-lg)',
      paddingInlineEnd: 'calc(var(--spacing) * 16)',
    },
    '.cm-markdown-code-line-first::after': {
      position: 'absolute',
      insetBlockStart: 'calc(var(--spacing) * 1.5)',
      insetInlineEnd: 'calc(var(--spacing) * 3)',
      color: 'var(--color-text-secondary)',
      content: 'attr(data-language)',
      fontFamily: 'var(--font-ui-family)',
      fontSize: 'var(--text-xs)',
    },
    '.cm-markdown-code-line-last': {
      borderEndStartRadius: 'var(--radius-lg)',
      borderEndEndRadius: 'var(--radius-lg)',
    },
    '.cm-line.cm-markdown-blockquote': {
      borderInlineStart: '4px solid var(--color-border-strong)',
      paddingInlineStart: 'calc(var(--spacing) * 3)',
    },
    '.cm-line.cm-markdown-horizontal-rule': {
      background: 'linear-gradient(var(--color-border-strong), var(--color-border-strong)) center / 100% 1px no-repeat',
    },
    '.cm-markdown-table': {
      overflowX: 'auto',
      marginBlock: '6px',
    },
    '.cm-line.cm-markdown-table-row': {
      display: 'flex',
      padding: '0',
    },
    '.cm-markdown-table-row:not(.cm-markdown-table-header) > .cm-markdown-table-cell': {
      borderBlockStart: 'var(--border-hairline-width) solid var(--color-border-subtle)',
    },
    '.cm-markdown-table-row > .cm-markdown-table-cell': {
      flexShrink: '0',
      flexBasis: 'calc(100% / var(--cm-markdown-columns))',
      minWidth: '108px',
      overflowX: 'auto',
      overflowWrap: 'anywhere',
      padding: 'calc(var(--spacing) * 2) calc(var(--spacing) * 3)',
    },
    '.cm-markdown-table-header .cm-markdown-table-cell': {
      fontWeight: '600',
    },
    '.cm-markdown-table-row .cm-widgetBuffer': {
      display: 'none',
    },
    '.cm-line.cm-markdown-table-separator': {
      fontSize: '0',
      lineHeight: '0',
      padding: '0',
    },
    '.cm-markdown-math-block': {
      overflowX: 'auto',
      paddingBlock: '6px',
      cursor: 'pointer',
    },
    '.cm-markdown-math-inline': {
      cursor: 'pointer',
    },
    '.cm-markdown-image': {
      maxWidth: '100%',
      borderRadius: 'var(--radius-md)',
      marginBlock: '6px',
      display: 'block',
    },
  });
}
