import type { Extension } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';

const URL_RE = /^(?:https?:\/\/|mailto:|www\.)\S+$/i;
const FORBIDDEN_PASTE_NODES = /link|image|url|code/i;

function resolveLinkHrefAtPos(view: EditorView, pos: number): string | null {
  let node = syntaxTree(view.state).resolveInner(pos, 1);
  for (;;) {
    if (node.name === 'URL')
      return view.state.doc.sliceString(node.from, node.to).trim();
    if (node.name === 'Link' || node.name === 'Autolink') {
      const urlNode = node.getChild('URL');
      if (urlNode)
        return view.state.doc.sliceString(urlNode.from, urlNode.to).trim();
      const raw = view.state.doc.sliceString(node.from, node.to);
      const m = /\]\(([^)\s]+)/.exec(raw) ?? /^<([^>\s]+)>$/.exec(raw);
      return m?.[1] ?? null;
    }
    if (!node.parent)
      return null;
    node = node.parent;
  }
}

export function createLinkAndPasteExtension(openFileLink?: (href: string) => void): Extension {
  return EditorView.domEventHandlers({
    paste(event, view) {
      if (view.state.readOnly)
        return false;
      const { main } = view.state.selection;
      if (main.empty)
        return false;
      const raw = event.clipboardData?.getData('text/plain')?.trim();
      if (!raw || !URL_RE.test(raw))
        return false;
      const href = /^www\./i.test(raw) ? `https://${raw}` : raw;
      let blocked = false;
      syntaxTree(view.state).iterate({
        from: main.from,
        to: main.to,
        enter(n) {
          if (FORBIDDEN_PASTE_NODES.test(n.name))
            blocked = true;
        },
      });
      if (blocked)
        return false;
      view.dispatch({
        changes: [
          { from: main.from, insert: '[' },
          { from: main.to, insert: `](${href})` },
        ],
        userEvent: 'input.paste',
        scrollIntoView: true,
      });
      return true;
    },
    click(event, view) {
      if (event.button !== 0 || event.detail > 1 || !view.state.selection.main.empty)
        return false;
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos == null)
        return false;
      const href = resolveLinkHrefAtPos(view, pos);
      if (!href)
        return false;
      event.preventDefault();
      if (/^(?:https?:\/\/|mailto:)/i.test(href)) {
        window.open(href, '_blank', 'noopener,noreferrer');
        return true;
      }
      openFileLink?.(href);
      return true;
    },
  });
}
