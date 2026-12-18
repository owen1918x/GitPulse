import type { Project } from '@gitpulse/shared';
import { pathKey, under } from './paths';

export interface ScanNode {
  path: string
  name: string
  depth: number
  children: Project[]
  project?: Project
  ancestors: string[]
}
export function buildScanTree(
  roots: string[],
  projects: Project[],
  term: string,
  collapsed: Set<string>,
) {
  const nodes = new Map<string, ScanNode>();
  const sorted = roots.slice().sort((a, b) => a.length - b.length);
  for (const p of projects) {
    if (![p.name, p.path].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
      continue;
    const base = sorted.find(root => under(p.path, root));
    const raw = p.path.replaceAll('\\', '/');
    const start = base ? pathKey(base).length : raw.lastIndexOf('/');
    const parts = [raw.slice(0, start), ...raw.slice(start).split('/').filter(Boolean)];
    const ancestors: string[] = [];
    for (let i = 0; i < parts.length - 1; i++) {
      const path = parts.slice(0, i + 1).join('/');
      const k = `folder:${path}`;
      const node: ScanNode = nodes.get(k) || {
        path,
        name: parts[i] || '/',
        depth: i,
        children: [],
        ancestors: ancestors.slice(),
      };
      node.children.push(p);
      nodes.set(k, node);
      ancestors.push(path);
    }
    nodes.set(p.id, {
      path: raw,
      name: p.name,
      depth: ancestors.length,
      children: [p],
      project: p,
      ancestors,
    });
  }
  return [...nodes.values()].filter(n => !n.ancestors.some(a => collapsed.has(a)));
}
