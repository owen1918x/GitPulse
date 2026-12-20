import type { Extension, Range } from '@codemirror/state';
import type { DecorationSet } from '@codemirror/view';
import type { MarkdownConfig } from '@lezer/markdown';
import { syntaxTree } from '@codemirror/language';
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { getEffectiveRanges, isRevealedBySearch, rangeOverlaps } from './state-fields';

let katexLoader: Promise<typeof import('katex')> | null = null;

function loadKatex() {
  if (!katexLoader) {
    katexLoader = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ]).then(([mod]) => mod);
  }
  return katexLoader;
}

/** Custom Lezer Markdown block + inline math nodes (`$$...$$`, `$...$`, `\[...\]`, `\(...\)`). */
export const mathMarkdownConfig: MarkdownConfig = {
  defineNodes: [
    { name: 'MathBlock', block: true },
    'MathInline',
    'MathContent',
  ],
  parseBlock: [
    {
      name: 'MathBlock',
      before: 'FencedCode',
      parse(cx, line) {
        if (line.indent >= line.baseIndent + 4)
          return false;
        const text = line.text.slice(line.pos).trim();
        const openDelim = text === '$$' ? '$$' : text === '\\[' ? '\\]' : null;
        if (!openDelim)
          return false;
        const start = cx.lineStart + line.pos;
        const contentElts = [];
        while (cx.nextLine()) {
          const cur = line.text.slice(line.basePos).trim();
          if (cur === openDelim) {
            cx.nextLine();
            break;
          }
          contentElts.push(cx.elt('MathContent', cx.lineStart + line.basePos, cx.lineStart + line.text.length));
        }
        cx.addElement(cx.elt('MathBlock', start, cx.prevLineEnd(), contentElts));
        return true;
      },
      endLeaf(_cx, line) {
        const text = line.text.slice(line.pos).trim();
        return line.indent < line.baseIndent + 4 && (text === '$$' || text === '\\[');
      },
    },
  ],
  parseInline: [
    {
      name: 'MathInline',
      before: 'Escape',
      parse(cx, next, pos) {
        // $...$ (not $$)
        if (next === 36) {
          if (cx.char(pos + 1) === 36 || cx.char(pos - 1) === 36)
            return -1;
          const rest = cx.slice(pos + 1, cx.end);
          if (!rest || /^\s/.test(rest))
            return -1;
          const match = /^[^$\n]+(?<!\s|\\)\$/.exec(rest);
          if (!match)
            return -1;
          return cx.addElement(cx.elt('MathInline', pos, pos + 1 + match[0].length));
        }
        // \(...\)
        if (next === 92 && cx.char(pos + 1) === 40) {
          const rest = cx.slice(pos + 2, cx.end);
          const endIdx = rest.indexOf('\\)');
          if (endIdx <= 0)
            return -1;
          return cx.addElement(cx.elt('MathInline', pos, pos + 2 + endIdx + 2));
        }
        return -1;
      },
    },
  ],
};

class MathWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly display: boolean,
    readonly raw: string,
    readonly endOffset: number,
  ) {
    super();
  }

  override eq(other: MathWidget) {
    return this.source === other.source && this.display === other.display && this.raw === other.raw;
  }

  override toDOM(view: EditorView) {
    const el = view.dom.ownerDocument.createElement(this.display ? 'div' : 'span');
    el.className = this.display ? 'cm-markdown-math-block' : 'cm-markdown-math-inline';
    el.textContent = this.raw;
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const base = view.posAtDOM(el);
      view.dispatch({ selection: { anchor: Math.min(view.state.doc.length, base + this.endOffset) } });
      view.focus();
    });
    void loadKatex().then((katex) => {
      if (!el.isConnected)
        return;
      el.innerHTML = katex.default.renderToString(this.source, {
        displayMode: this.display,
        throwOnError: false,
      });
      view.requestMeasure();
    }).catch(() => {});
    return el;
  }
}

const setMathFocused = StateEffect.define<boolean>();

function collectMathDecorations(state: Parameters<typeof syntaxTree>[0]): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter(nodeRef) {
      const { name, from, to, node } = nodeRef;
      const isBlock = name === 'MathBlock';
      const isFencedMath = name === 'FencedCode'
        && (() => {
          const info = node.getChild('CodeInfo');
          return !!info && state.sliceDoc(info.from, info.to).trim().split(/\s+/, 1)[0] === 'math';
        })();
      if (!isBlock && name !== 'MathInline' && !isFencedMath)
        return;

      const raw = state.sliceDoc(from, to);
      let source = '';
      let endOffset = raw.length;
      if (isBlock || isFencedMath) {
        const children = node.getChildren(isBlock ? 'MathContent' : 'CodeText');
        if (!children.length)
          return false;
        source = children.map(c => state.sliceDoc(c.from, c.to)).join('\n').trim();
        endOffset = children[children.length - 1].to - from;
      }
      else {
        source = raw.startsWith('\\(') ? raw.slice(2, -2).trim() : raw.slice(1, -1).trim();
        endOffset = Math.max(1, raw.length - (raw.startsWith('\\(') ? 2 : 1));
      }

      if (source) {
        ranges.push(
          Decoration.replace({
            block: isBlock || isFencedMath,
            widget: new MathWidget(source, isBlock || isFencedMath, raw, endOffset),
          }).range(from, to),
        );
      }
      return false;
    },
  });
  return Decoration.set(ranges, true);
}

export function createMathExtension(): Extension {
  const mathField = StateField.define<{ focused: boolean, all: DecorationSet, active: DecorationSet }>({
    create(state) {
      const all = collectMathDecorations(state);
      return { focused: false, all, active: all };
    },
    update(val, tr) {
      const focused = tr.effects.find(e => e.is(setMathFocused))?.value ?? val.focused;
      const all = tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state)
        ? collectMathDecorations(tr.state)
        : val.all;
      if (all === val.all && !tr.selection && focused === val.focused)
        return val;
      let active = all;
      const activeRanges = focused ? getEffectiveRanges(tr.state) : [];
      for (const r of activeRanges) {
        active = active.update({
          filterFrom: r.from,
          filterTo: r.to,
          filter: (from, to) => !rangeOverlaps(r, from, to) && !isRevealedBySearch(tr.state, from, to),
        });
      }
      return { focused, all, active };
    },
    provide: f => EditorView.decorations.from(f, v => v.active),
  });

  return [
    mathField,
    EditorView.focusChangeEffect.of((_state, focusing) => setMathFocused.of(focusing)),
  ];
}
