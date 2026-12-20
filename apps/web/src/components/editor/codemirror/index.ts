import type { Extension } from '@codemirror/state';
import type { RegisterMermaidHost } from './mermaid-extension';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap, searchPanelOpen } from '@codemirror/search';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder as placeholderExt, ViewPlugin } from '@codemirror/view';
import { GFM } from '@lezer/markdown';
import { createLinkAndPasteExtension } from './link-and-paste';
import { createLiveMarkdownDecorations } from './live-decorations';
import { createMathExtension, mathMarkdownConfig } from './math-extension';
import { createMermaidExtension } from './mermaid-extension';
import {
  dragFreezeSelectionField,
  frontmatterField,
  searchSelectRevealField,
  setextHeadingGuardField,
  setFrozenDragRanges,
} from './state-fields';
import { createMarkdownEditorTheme, markdownHighlightStyle } from './theme';

export interface LiveMarkdownOptions {
  source?: boolean
  preset: 'full' | 'compact'
  readOnly?: boolean
  placeholderText?: string
  maxLength?: number
  submitOnEnter?: boolean
  onChange?: (doc: string) => void
  onSave?: () => void
  onCancel?: () => void
  openFileLink?: (href: string) => void
  resolveImageSrc?: (rawHref: string) => string | null
  registerMermaidHost?: RegisterMermaidHost
  onMentionTrigger?: (query: string | null, coords: { left: number, bottom: number } | null) => void
}

export const presentation = new Compartment();
export const readOnlyCompartment = new Compartment();

export function readOnlyExtension(readOnly: boolean): Extension {
  return readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [];
}

function isInsideFencedCode(state: EditorState, pos: number): boolean {
  let node = syntaxTree(state).resolveInner(pos, -1);
  for (;;) {
    if (node.name === 'FencedCode' || node.name === 'CodeText')
      return true;
    if (!node.parent)
      return false;
    node = node.parent;
  }
}

export function markdownPresentation(options: LiveMarkdownOptions): Extension {
  if (options.source)
    return EditorView.theme({ '&.cm-editor .cm-scroller': { fontFamily: 'var(--font-mono)', fontSize: '13px' } });

  const live: Extension[] = [
    createLiveMarkdownDecorations({ resolveImageSrc: options.resolveImageSrc }),
    createLinkAndPasteExtension(options.openFileLink),
  ];
  if (options.preset === 'full') {
    live.push(frontmatterField, createMathExtension());
    if (options.registerMermaidHost)
      live.push(createMermaidExtension(options.registerMermaidHost));
  }
  return live;
}

export function createLiveMarkdownExtensions(options: LiveMarkdownOptions): Extension[] {
  let pointerDrag: { view: EditorView, startRanges: readonly import('@codemirror/state').SelectionRange[] } | null = null;
  let destroyed = false;

  const releaseDrag = () => {
    const current = pointerDrag;
    queueMicrotask(() => {
      if (!current || pointerDrag !== current || destroyed)
        return;
      if (current.view.state.field(dragFreezeSelectionField, false) != null)
        current.view.dispatch({ effects: setFrozenDragRanges.of(null) });
      pointerDrag = null;
    });
  };

  const shortcuts = [
    ...(options.onSave
      ? [{
          key: 'Mod-s',
          run: () => {
            options.onSave?.();
            return true;
          },
        }]
      : []),
    ...(options.onSave
      ? [{
          key: 'Mod-Enter',
          run: () => {
            options.onSave?.();
            return true;
          },
        }]
      : []),
    ...(options.submitOnEnter && options.onSave
      ? [{
          key: 'Enter',
          run: (view: EditorView) => {
            if (isInsideFencedCode(view.state, view.state.selection.main.head))
              return false;
            options.onSave?.();
            return true;
          },
        }]
      : []),
    ...(options.onCancel
      ? [{
          key: 'Escape',
          run: (view: EditorView) => {
            if (searchPanelOpen(view.state))
              return false;
            options.onCancel?.();
            return true;
          },
        }]
      : []),
  ];

  const exts: Extension[] = [
    history(),
    EditorView.lineWrapping,
    Prec.high(keymap.of(shortcuts)),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
    search({ top: true }),
    highlightSelectionMatches(),
    markdown({
      base: markdownLanguage,
      extensions: options.preset === 'full' ? [GFM, mathMarkdownConfig] : [GFM],
    }),
    dragFreezeSelectionField,
    searchSelectRevealField,
    setextHeadingGuardField,
    EditorState.transactionExtender.of((tr) => {
      if (pointerDrag && tr.isUserEvent('select.pointer') && !tr.startState.field(dragFreezeSelectionField, false))
        return { effects: setFrozenDragRanges.of(pointerDrag.startRanges) };
      return null;
    }),
    EditorView.focusChangeEffect.of((state, focusing) =>
      !focusing && state.field(dragFreezeSelectionField, false) != null
        ? setFrozenDragRanges.of(null)
        : null,
    ),
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (event.button !== 0)
          return false;
        pointerDrag = { view, startRanges: view.hasFocus ? view.state.selection.ranges : [] };
        view.contentDOM.ownerDocument.addEventListener('mouseup', releaseDrag, { once: true });
        return false;
      },
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged)
        options.onChange?.(update.state.doc.toString());
      if (update.focusChanged && !update.view.hasFocus)
        pointerDrag = null;

      // Detect `@query` project mention trigger in compact mode (Notes / QuickNote)
      if (options.onMentionTrigger && (update.docChanged || update.selectionSet || update.focusChanged)) {
        if (!update.view.hasFocus || !update.state.selection.main.empty) {
          options.onMentionTrigger(null, null);
          return;
        }
        const head = update.state.selection.main.head;
        const line = update.state.doc.lineAt(head);
        const before = line.text.slice(0, head - line.from);
        const match = /(?:^|\s)@([^\s@]{0,32})$/.exec(before);
        if (match && !isInsideFencedCode(update.state, head)) {
          const coords = update.view.coordsAtPos(head);
          options.onMentionTrigger(match[1], coords ? { left: coords.left, bottom: coords.bottom } : null);
        }
        else {
          options.onMentionTrigger(null, null);
        }
      }
    }),
    markdownHighlightStyle,
    createMarkdownEditorTheme(options.preset),
  ];

  exts.push(presentation.of(markdownPresentation(options)));

  if (options.maxLength) {
    const limit = options.maxLength;
    exts.push(EditorState.changeFilter.of(tr => tr.newDoc.length <= limit));
  }

  exts.push(readOnlyCompartment.of(readOnlyExtension(!!options.readOnly)));

  if (options.placeholderText) {
    exts.push(placeholderExt(options.placeholderText));
  }

  // Cleanup hook when view destroys
  exts.push(
    ViewPlugin.define(() => ({
      destroy() {
        destroyed = true;
        pointerDrag = null;
      },
    })),
  );

  return exts;
}
