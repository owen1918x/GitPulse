import type { Extension, Range } from '@codemirror/state';
import type { DecorationSet } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

export interface MermaidPortalHost {
  id: number
  code: string
  host: HTMLElement
  from: number
  to: number
}

export type RegisterMermaidHost = (portal: MermaidPortalHost) => () => void;

const cleanups = new WeakMap<HTMLElement, () => void>();
let nextMermaidId = 1;

class MermaidWidget extends WidgetType {
  constructor(
    readonly id: number,
    readonly code: string,
    readonly from: number,
    readonly to: number,
    readonly registerHost: RegisterMermaidHost,
  ) {
    super();
  }

  override eq(other: MermaidWidget) {
    return this.id === other.id && this.code === other.code;
  }

  override toDOM(view: EditorView) {
    const host = view.dom.ownerDocument.createElement('div');
    host.className = 'cm-mermaid-host flow-root';
    const unregister = this.registerHost({
      id: this.id,
      code: this.code,
      host,
      from: this.from,
      to: this.to,
    });
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => view.requestMeasure())
      : null;
    observer?.observe(host);
    cleanups.set(host, () => {
      observer?.disconnect();
      unregister();
    });
    queueMicrotask(() => view.requestMeasure());
    return host;
  }

  override destroy(dom: HTMLElement) {
    cleanups.get(dom)?.();
    cleanups.delete(dom);
  }
}

function collectPrevious(set: DecorationSet) {
  const map = new Map<number, { id: number, code: string, to: number }>();
  for (const cursor = set.iter(); cursor.value; cursor.next()) {
    const widget = cursor.value.spec.widget;
    if (widget instanceof MermaidWidget)
      map.set(cursor.from, { id: widget.id, code: widget.code, to: cursor.to });
  }
  return map;
}

function buildMermaidDecorations(
  state: Parameters<typeof syntaxTree>[0],
  registerHost: RegisterMermaidHost,
  prev?: Map<number, { id: number, code: string, to: number }>,
): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter(nodeRef) {
      if (nodeRef.name !== 'FencedCode')
        return;
      if (nodeRef.node.getChildren('CodeMark').length !== 2)
        return false;
      const info = nodeRef.node.getChild('CodeInfo');
      if (!info || state.doc.sliceString(info.from, info.to).trim().split(/\s+/, 1)[0] !== 'mermaid')
        return false;
      const from = state.doc.lineAt(nodeRef.from).from;
      const to = state.doc.lineAt(nodeRef.to).to;
      // Reveal raw source when cursor is inside the mermaid block
      const sel = state.selection.main;
      if (sel.from >= from && sel.to <= to && state.selection.ranges.length > 0 && sel.from > from && sel.to < to)
        return false;

      const code = nodeRef.node.getChildren('CodeText').map(c => state.doc.sliceString(c.from, c.to)).join('');
      const old = prev?.get(from);
      const id = old && old.to === to && old.code === code ? old.id : nextMermaidId++;
      ranges.push(
        Decoration.replace({
          block: true,
          widget: new MermaidWidget(id, code, from, to, registerHost),
        }).range(from, to),
      );
      return false;
    },
  });
  return Decoration.set(ranges, true);
}

export function createMermaidExtension(registerHost: RegisterMermaidHost): Extension {
  return StateField.define<DecorationSet>({
    create: state => buildMermaidDecorations(state, registerHost),
    update(value, tr) {
      if (!tr.docChanged && !tr.selection && syntaxTree(tr.startState) === syntaxTree(tr.state))
        return value;
      const mapped = tr.docChanged ? value.map(tr.changes) : value;
      return buildMermaidDecorations(tr.state, registerHost, collectPrevious(mapped));
    },
    provide: field => [
      EditorView.decorations.from(field),
      EditorView.atomicRanges.of(view => view.state.field(field)),
    ],
  });
}
