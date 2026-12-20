import type { Range } from '@codemirror/state';
import type { DecorationSet, KeyBinding, ViewUpdate } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { syntaxTree } from '@codemirror/language';
import { BlockWrapper, Decoration, EditorView, keymap, ViewPlugin, WidgetType } from '@codemirror/view';
import {
  getEffectiveRanges,
  isRevealedBySearch,
  isSetextHeadingAt,
  rangeOverlaps,
  setextHeadingGuardField,
} from './state-fields';

const BULLETS = ['\u2022', '\u25E6', '\u25AA'];
const BLOCK_CONTAINERS = ['FencedCode', 'CodeBlock', 'Table', 'Blockquote', 'HTMLBlock'];
const LIST_TYPES = new Set(['OrderedList', 'BulletList']);
const NON_SPACE_RE = /[^\t ]|$/;

class ListMarkerWidget extends WidgetType {
  constructor(readonly marker: string) {
    super();
  }

  override eq(other: ListMarkerWidget) {
    return this.marker === other.marker;
  }

  override ignoreEvent() {
    return false;
  }

  override toDOM(view: EditorView) {
    const span = view.dom.ownerDocument.createElement('span');
    span.className = 'cm-markdown-list-marker';
    span.textContent = this.marker;
    return span;
  }
}

class TaskCheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly pos: number) {
    super();
  }

  override eq(other: TaskCheckboxWidget) {
    return this.checked === other.checked && this.pos === other.pos;
  }

  override ignoreEvent() {
    return true;
  }

  override toDOM(view: EditorView) {
    const input = view.dom.ownerDocument.createElement('input');
    input.type = 'checkbox';
    input.className = 'cm-markdown-task-checkbox';
    input.checked = this.checked;
    input.setAttribute('aria-label', this.checked ? '已完成任务' : '未完成任务');
    input.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (view.state.readOnly)
        return;
      const slice = view.state.sliceDoc(this.pos, this.pos + 3);
      if (slice === '[ ]' || slice === '[x]' || slice === '[X]') {
        view.dispatch({
          changes: { from: this.pos, to: this.pos + 3, insert: this.checked ? '[ ]' : '[x]' },
        });
      }
    });
    return input;
  }
}

class BreakWidget extends WidgetType {
  override get lineBreaks() {
    return 1;
  }

  override ignoreEvent() {
    return false;
  }

  override toDOM(view: EditorView) {
    return view.dom.ownerDocument.createElement('br');
  }
}

class InlineImageWidget extends WidgetType {
  constructor(readonly alt: string, readonly src: string, readonly title?: string) {
    super();
  }

  override eq(other: InlineImageWidget) {
    return this.alt === other.alt && this.src === other.src && this.title === other.title;
  }

  override ignoreEvent() {
    return false;
  }

  override toDOM(view: EditorView) {
    const img = view.dom.ownerDocument.createElement('img');
    img.src = this.src;
    img.alt = this.alt;
    if (this.title)
      img.title = this.title;
    img.className = 'cm-markdown-image';
    img.onload = () => view.requestMeasure();
    return img;
  }
}

const breakWidget = new BreakWidget();
const hideDeco = Decoration.replace({});
const blockquoteDeco = Decoration.line({ class: 'cm-markdown-blockquote' });
const pendingHeadingDeco = Decoration.line({ class: 'file-editor-pending-heading' });
const hrDeco = Decoration.line({ class: 'cm-markdown-horizontal-rule' });
const tableCellDeco = Decoration.mark({ class: 'cm-markdown-table-cell', inclusive: true });
const tableLineDecos: Record<string, Decoration> = {
  TableRow: Decoration.line({ class: 'cm-markdown-table-row' }),
  TableHeader: Decoration.line({ class: 'cm-markdown-table-row cm-markdown-table-header' }),
  TableDelimiter: Decoration.line({ class: 'cm-markdown-table-separator' }),
};

export interface LiveDecorationsOptions {
  resolveImageSrc?: (rawHref: string) => string | null
}

function isHeaderMarkRevealed(view: EditorView, from: number, to: number): boolean {
  const after = view.state.doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
  if (isRevealedBySearch(view.state, from, after))
    return true;
  if (!view.hasFocus)
    return false;
  const lineEnd = view.state.doc.lineAt(from).to;
  return getEffectiveRanges(view.state).some(r => rangeOverlaps(r, from, after, lineEnd));
}

function isNodeRevealed(view: EditorView, from: number, to: number): boolean {
  if (isRevealedBySearch(view.state, from, to))
    return true;
  if (!view.hasFocus)
    return false;
  return getEffectiveRanges(view.state).some(
    r => rangeOverlaps(r, from, to) && (!r.empty || (r.from >= from && r.from <= to)),
  );
}

function* linesInRange(view: EditorView, from: number, to: number, visibleFrom: number, visibleTo: number) {
  const { doc } = view.state;
  const startLine = doc.lineAt(Math.max(from, visibleFrom)).number;
  const endLine = doc.lineAt(Math.min(to, visibleTo)).number;
  for (let n = startLine; n <= endLine; n++)
    yield doc.line(n);
}

function measureListIndentWidths(listItem: SyntaxNode): string[] | null {
  const widths: string[] = [];
  let parent = listItem.parent;
  while (parent) {
    if (parent.name === 'Blockquote')
      return null;
    if (LIST_TYPES.has(parent.name)) {
      let digits = 1;
      if (parent.name === 'OrderedList') {
        for (let child = parent.firstChild; child; child = child.nextSibling) {
          const mark = child.getChild('ListMark');
          if (mark)
            digits = Math.max(digits, mark.to - mark.from);
        }
      }
      widths.push(`max(var(--spacing) * 6, ${digits} * var(--cm-list-digit) + var(--spacing) * 1.5)`);
    }
    parent = parent.parent;
  }
  return widths;
}

function buildLiveDecorations(view: EditorView, opts: LiveDecorationsOptions) {
  const decos: Range<Decoration>[] = [];
  const tableWrappers = new Map<number, Range<BlockWrapper>>();
  const tree = syntaxTree(view.state);
  const { doc } = view.state;
  const setextLineEnd = view.hasFocus ? view.state.field(setextHeadingGuardField, false) ?? null : null;

  for (const vis of view.visibleRanges) {
    // 1. Hanging-indent list markers
    const firstLine = doc.lineAt(vis.from).number;
    const lastLine = doc.lineAt(vis.to).number;
    for (let ln = firstLine; ln <= lastLine; ln++) {
      const line = doc.line(ln);
      const offset = line.text.search(NON_SPACE_RE);
      let node: SyntaxNode | null = tree.resolveInner(line.from + offset, 1);
      let insideBlock = false;
      while (node && node.name !== 'ListItem') {
        if (BLOCK_CONTAINERS.includes(node.name))
          insideBlock = true;
        node = node.parent;
      }
      const mark = node?.name === 'ListItem' ? node.getChild('ListMark') : null;
      if (!node || !mark)
        continue;
      const widths = measureListIndentWidths(node);
      if (!widths || (!insideBlock && !line.text.trim()))
        continue;
      const isMarkLine = mark.from >= line.from;
      const contentStart = isMarkLine
        ? mark.to + line.text.slice(mark.to - line.from).search(NON_SPACE_RE)
        : line.from + offset;
      const cursorOnPrefix = !insideBlock && (
        isRevealedBySearch(view.state, line.from, contentStart)
        || (view.hasFocus && getEffectiveRanges(view.state).some(
          r => rangeOverlaps(r, line.from, contentStart, isMarkLine ? line.to : contentStart)
            && (!r.empty || r.from < contentStart),
        ))
      );
      if (cursorOnPrefix)
        continue;

      const indentExpr = `calc(${widths.join(' + ')})`;
      const style = insideBlock
        ? `margin-inline-start:${indentExpr}`
        : `padding-inline-start:${indentExpr};--marker-width:${widths[0]}`;
      decos.push(Decoration.line({ attributes: { style } }).range(line.from));
      if (!insideBlock) {
        if (isMarkLine) {
          const markerText = node.parent?.name === 'BulletList'
            ? BULLETS[Math.min(widths.length, BULLETS.length) - 1]
            : view.state.sliceDoc(mark.from, mark.to);
          decos.push(Decoration.replace({ widget: new ListMarkerWidget(markerText) }).range(line.from, contentStart));
        }
        else if (contentStart > line.from) {
          decos.push(hideDeco.range(line.from, contentStart));
        }
      }
    }

    // 2. AST syntax-node decorations
    tree.iterate({
      from: vis.from,
      to: vis.to,
      enter(nodeRef) {
        const { name, from, to, node } = nodeRef;
        if (name === 'MathBlock' || name === 'MathInline')
          return false;

        // Skip mermaid/math fenced code (handled by dedicated fields)
        if (name === 'FencedCode') {
          const info = node.getChild('CodeInfo');
          const lang = info ? doc.sliceString(info.from, info.to).trim().split(/\s+/, 1)[0] : '';
          if (lang === 'mermaid' || lang === 'math')
            return false;
          const marks = node.getChildren('CodeMark');
          if (marks.length === 2) {
            const startNum = doc.lineAt(from).number;
            const endNum = doc.lineAt(to).number;
            if (startNum < endNum) {
              const revealed = isNodeRevealed(view, from, to);
              const firstDeco = Decoration.line({
                class: 'cm-markdown-code-line cm-markdown-code-line-first',
                attributes: lang ? { 'data-language': lang } : undefined,
              });
              const midDeco = Decoration.line({ class: 'cm-markdown-code-line' });
              const lastDeco = Decoration.line({ class: 'cm-markdown-code-line cm-markdown-code-line-last' });
              for (const l of linesInRange(view, from, to, vis.from, vis.to)) {
                if (l.number > startNum && l.number < endNum) {
                  decos.push(midDeco.range(l.from));
                }
                else {
                  decos.push((l.number === startNum ? firstDeco : lastDeco).range(l.from));
                  if (!revealed)
                    decos.push(hideDeco.range(l.from, l.to));
                }
              }
            }
          }
          return;
        }

        // Inline <br> tags
        if (name === 'HTMLTag') {
          const raw = doc.sliceString(from, to);
          if (/^<br[\t ]*\/?>$/i.test(raw) && !isNodeRevealed(view, from, to))
            decos.push(Decoration.replace({ widget: breakWidget }).range(from, to));
          return;
        }

        // Interactive GFM TaskList checkboxes
        if (name === 'TaskMarker') {
          const raw = doc.sliceString(from, to);
          if ((raw === '[ ]' || raw === '[x]' || raw === '[X]') && !isNodeRevealed(view, from, to)) {
            decos.push(
              Decoration.replace({ widget: new TaskCheckboxWidget(raw !== '[ ]', from) }).range(from, to),
            );
          }
          return;
        }

        // Inline images
        if (name === 'Image' && opts.resolveImageSrc) {
          if (!isNodeRevealed(view, from, to)) {
            const raw = doc.sliceString(from, to);
            const m = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+["']([^"']*)["'])?\)$/.exec(raw);
            if (m) {
              const resolved = opts.resolveImageSrc(m[2]);
              if (resolved) {
                decos.push(
                  Decoration.replace({ widget: new InlineImageWidget(m[1], resolved, m[3]) }).range(from, to),
                );
                return false;
              }
            }
          }
          return;
        }

        // GFM Flex Tables via BlockWrapper
        if (name === 'Table') {
          const headerLine = doc.lineAt(from);
          const delimLine = headerLine.number < doc.lines ? doc.line(headerLine.number + 1) : null;
          const cols = delimLine?.text.match(/-+/g)?.length ?? 1;
          const wrapper = BlockWrapper.create({
            tagName: 'div',
            attributes: { class: 'cm-markdown-table', style: `--cm-markdown-columns: ${cols}` },
          });
          tableWrappers.set(headerLine.from, wrapper.range(headerLine.from, to));
          return;
        }
        if (name === 'TableDelimiter') {
          decos.push(hideDeco.range(from, to));
          return;
        }
        if (node.parent?.name === 'Table' && tableLineDecos[name]) {
          decos.push(tableLineDecos[name].range(doc.lineAt(from).from));
          return;
        }
        if (name === 'TableCell') {
          decos.push(tableCellDeco.range(from, to));
          return;
        }

        const parent = node.parent;
        if (name === 'Blockquote' && parent?.name !== 'Blockquote') {
          for (const l of linesInRange(view, from, to, vis.from, vis.to))
            decos.push(blockquoteDeco.range(l.from));
          return;
        }
        if (setextLineEnd !== null && isSetextHeadingAt(node, setextLineEnd)) {
          for (const l of linesInRange(view, from, to, vis.from, vis.to))
            decos.push(pendingHeadingDeco.range(l.from));
          return;
        }
        if (name === 'HeaderMark' && setextLineEnd !== null && isSetextHeadingAt(parent, setextLineEnd))
          return;

        if (name === 'HorizontalRule') {
          decos.push(hrDeco.range(doc.lineAt(from).from));
          if (!isNodeRevealed(view, from, to))
            decos.push(hideDeco.range(from, to));
          return;
        }

        if (name === 'QuoteMark') {
          let depth = 0;
          for (let p = parent; p; p = p.parent) {
            if (p.name === 'Blockquote')
              depth++;
          }
          if (depth === 1 && !isNodeRevealed(view, from, to + 1)) {
            const nextChar = doc.sliceString(to, to + 1);
            decos.push(hideDeco.range(from, /[\t ]/.test(nextChar) ? to + 1 : to));
          }
          return;
        }

        if (!parent)
          return;

        // Hide HeaderMark (`# `)
        if (name === 'HeaderMark') {
          if (!isHeaderMarkRevealed(view, from, to)) {
            const after = doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
            decos.push(hideDeco.range(from, after));
          }
          return;
        }

        // Hide inline formatting marks (`*`, `**`, `~~`, `` ` ``)
        if (
          name === 'EmphasisMark'
          || name === 'StrikethroughMark'
          || (name === 'CodeMark' && parent.name === 'InlineCode')
        ) {
          if (!isNodeRevealed(view, parent.from, parent.to))
            decos.push(hideDeco.range(from, to));
          return;
        }

        // Hide Link syntax (`[`, `]`, `(url)`) and Autolink `<` `>`
        if (
          (parent.name === 'Link' && (name === 'LinkMark' || name === 'URL' || name === 'LinkTitle'))
          || (parent.name === 'Autolink' && name === 'LinkMark')
        ) {
          const urlNode = parent.getChild('URL');
          if (urlNode && isRevealedBySearch(view.state, urlNode.from, urlNode.to))
            return;
          if (!isNodeRevealed(view, parent.from, parent.to))
            decos.push(hideDeco.range(from, to));
        }
      },
    });
  }

  return {
    decorations: Decoration.set(decos, true),
    tables: BlockWrapper.set([...tableWrappers.values()], true),
  };
}

function createTableHorizontalScrollKeymap(): KeyBinding[] {
  const scrollEdge = (edge: 'start' | 'end') => (view: EditorView) => {
    const { node } = view.domAtPos(view.state.selection.main.head);
    const el = node instanceof Element ? node : node.parentElement;
    const table = el?.closest('.cm-markdown-table');
    if (table)
      table.scrollLeft = edge === 'end' ? table.scrollWidth : 0;
    return false;
  };
  const toStart = scrollEdge('start');
  const toEnd = scrollEdge('end');
  return [
    { key: 'Home', run: toStart, shift: toStart },
    { mac: 'Cmd-ArrowLeft', run: toStart, shift: toStart },
    { key: 'End', run: toEnd, shift: toEnd },
    { mac: 'Cmd-ArrowRight', run: toEnd, shift: toEnd },
  ];
}

export function createLiveMarkdownDecorations(opts: LiveDecorationsOptions = {}) {
  const plugin = ViewPlugin.fromClass(
    class {
      result: { decorations: DecorationSet, tables: ReturnType<typeof BlockWrapper.set> };

      constructor(view: EditorView) {
        this.result = buildLiveDecorations(view, opts);
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged
          || update.focusChanged
          || update.selectionSet
          || update.viewportChanged
          || syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.result = buildLiveDecorations(update.view, opts);
        }
      }
    },
    {
      decorations: v => v.result.decorations,
      provide: p => EditorView.blockWrappers.of(view => view.plugin(p)?.result.tables ?? BlockWrapper.set([])),
    },
  );

  const tableScrollHandler = EditorView.scrollHandler.of((view, range) => {
    const { node } = view.domAtPos(range.head, range.head > range.anchor ? -1 : 1);
    const el = node instanceof Element ? node : node.parentElement;
    const cell = el?.closest('.cm-markdown-table-cell');
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return false;
  });

  return [plugin, tableScrollHandler, keymap.of(createTableHorizontalScrollKeymap())];
}
