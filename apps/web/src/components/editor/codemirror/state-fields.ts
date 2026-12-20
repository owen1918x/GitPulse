import type { SelectionRange } from '@codemirror/state';
import type { FrontmatterEntry } from './frontmatter';
import { syntaxTree } from '@codemirror/language';
import { searchPanelOpen } from '@codemirror/search';
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { parseFrontmatter } from './frontmatter';

/**
 * 1. Drag-selection freeze state (prevents live-markdown markers from jumping mid-drag).
 */
export const setFrozenDragRanges = StateEffect.define<readonly SelectionRange[] | null>();

export const dragFreezeSelectionField = StateField.define<readonly SelectionRange[] | null>({
  create: () => null,
  update(value, tr) {
    const effect = tr.effects.find(e => e.is(setFrozenDragRanges));
    if (effect)
      return effect.value;
    if (value && tr.docChanged)
      return value.map(r => r.map(tr.changes));
    return value;
  },
});

export function getEffectiveRanges(state: Parameters<typeof syntaxTree>[0]): readonly SelectionRange[] {
  return state.field(dragFreezeSelectionField, false) ?? state.selection.ranges;
}

export function rangeOverlaps(range: SelectionRange, from: number, to: number, lineEnd = to): boolean {
  return (
    (range.from >= from && range.to <= to)
    || (range.from > from && range.from < to)
    || (range.to > from && range.to < to)
    || (range.from === from && range.to <= lineEnd)
  );
}

/**
 * 2. Search-select reveal state (reveals hidden link URLs / marks when Ctrl+F lands inside).
 */
export const searchSelectRevealField = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    if (tr.selection)
      return tr.isUserEvent('select.search');
    return value && !tr.docChanged;
  },
});

export function isRevealedBySearch(state: Parameters<typeof syntaxTree>[0], from: number, to: number): boolean {
  if (!state.field(searchSelectRevealField, false) || !searchPanelOpen(state))
    return false;
  return state.selection.ranges.some(r => !r.empty && r.from < to && r.to > from);
}

/**
 * 3. Setext heading input guard (prevents font-size flicker while typing `---` below text).
 */
const clearSetextGuard = StateEffect.define<null>();

export function isSetextHeadingAt(node: { name: string, to: number } | null, lineEnd: number): boolean {
  return node?.to === lineEnd && (node.name === 'SetextHeading1' || node.name === 'SetextHeading2');
}

export const setextHeadingGuardField = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    if (tr.effects.some(e => e.is(clearSetextGuard)))
      return null;
    const lineEnd = tr.newDoc.lineAt(tr.newSelection.main.head).to;
    if (!tr.docChanged)
      return value === lineEnd ? value : null;
    if (!tr.isUserEvent('input.type') && !tr.isUserEvent('delete'))
      return null;
    const prevPos = tr.changes.invertedDesc.mapPos(lineEnd, 1);
    if (value !== prevPos) {
      const resolved = syntaxTree(tr.startState).resolve(prevPos, -1);
      const target = resolved.name === 'HeaderMark' ? resolved.parent : resolved;
      if (isSetextHeadingAt(target, prevPos))
        return null;
    }
    return lineEnd;
  },
  provide: () => EditorView.focusChangeEffect.of((_state, focusing) => (focusing ? null : clearSetextGuard.of(null))),
});

/**
 * 4. YAML frontmatter atomic hiding + structured metadata extraction.
 */
export interface FrontmatterFieldState {
  ranges: ReturnType<typeof Decoration.set>
  entries: FrontmatterEntry[] | null
  endPos: number
}

function computeFrontmatter(doc: Parameters<typeof syntaxTree>[0]['doc']): FrontmatterFieldState {
  const firstLine = doc.line(1).text;
  if (!firstLine.includes('---'))
    return { ranges: Decoration.none, entries: null, endPos: 0 };
  const parsed = parseFrontmatter(doc.toString());
  if (!parsed)
    return { ranges: Decoration.none, entries: null, endPos: 0 };
  const endOffset = Math.max(0, parsed.rawLength - 1);
  const endLineTo = doc.lineAt(endOffset).to;
  return {
    ranges: Decoration.set(Decoration.replace({ block: true }).range(0, endLineTo)),
    entries: parsed.entries,
    endPos: endLineTo,
  };
}

export const frontmatterField = StateField.define<FrontmatterFieldState>({
  create: state => computeFrontmatter(state.doc),
  update(value, tr) {
    if (!tr.docChanged)
      return value;
    const checkEnd = value.endPos > 0 ? value.endPos + 1 : tr.startState.doc.line(1).to + 1;
    let shouldRecompute = tr.changes.touchesRange(0, checkEnd);
    if (!shouldRecompute && value.endPos === 0) {
      tr.changes.iterChanges((_fa, _ta, fb, tb, inserted) => {
        if (shouldRecompute)
          return;
        if (/---|:/.test(inserted.toString())
          || /^-{3,}$/.test(tr.state.doc.lineAt(fb).text.trim())
          || /^-{3,}$/.test(tr.state.doc.lineAt(tb).text.trim())) {
          shouldRecompute = true;
        }
      });
    }
    if (!shouldRecompute) {
      return {
        ranges: value.ranges.map(tr.changes),
        entries: value.entries,
        endPos: tr.changes.mapPos(value.endPos),
      };
    }
    return computeFrontmatter(tr.state.doc);
  },
  provide: field => [
    EditorView.decorations.compute([field, 'selection'], (state) => {
      const fm = state.field(field);
      if (!fm.endPos)
        return Decoration.none;
      const sel = state.selection.main;
      return sel.empty || sel.from >= fm.endPos ? fm.ranges : Decoration.none;
    }),
    EditorView.atomicRanges.of(view => view.state.field(field).ranges),
  ],
});
