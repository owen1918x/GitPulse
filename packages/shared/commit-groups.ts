import type { Project, Row } from './project';
import { upstreamCycle } from './project';

export type GroupedRow = Row & { alsoIn: string[] };
export interface ProjectGroup {
  pid: string
  rows: GroupedRow[]
  add: number
  del: number
  first: GroupedRow
  last: GroupedRow
}
export interface SharedCommits {
  main: string
  copies: string[]
  count: number
}

/**
 * Groups commits by project, keeping the input order within each group.
 * Unlinked copies of one repository report the same hash; each such commit is listed once,
 * under the project with the most commits, and the overlap is reported for linking.
 */
export function groupByProject(rows: readonly Row[], label: (pid: string) => string) {
  const sizes = new Map<string, number>();
  const byHash = new Map<string, Set<string>>();
  for (const row of rows) {
    sizes.set(row.pid, (sizes.get(row.pid) ?? 0) + 1);
    const owners = byHash.get(row.hash) ?? new Set();
    byHash.set(row.hash, owners.add(row.pid));
  }
  const rank = (a: string, b: string) => sizes.get(b)! - sizes.get(a)! || label(a).localeCompare(label(b));
  const groups = new Map<string, ProjectGroup>();
  const shared = new Map<string, SharedCommits>();
  const unique: GroupedRow[] = [];
  for (const row of rows) {
    const [main, ...copies] = [...byHash.get(row.hash)!].sort(rank);
    if (row.pid !== main)
      continue;
    const kept = { ...row, alsoIn: copies };
    const group = groups.get(main) ?? { pid: main, rows: [], add: 0, del: 0, first: kept, last: kept };
    groups.set(main, group);
    unique.push(kept);
    group.rows.push(kept);
    group.add += row.add;
    group.del += row.del;
    if (row.ts < group.first.ts)
      group.first = kept;
    if (row.ts > group.last.ts)
      group.last = kept;
    if (copies.length) {
      const key = [main, ...copies].join('\n');
      const entry = shared.get(key) ?? { main, copies, count: 0 };
      shared.set(key, entry);
      entry.count++;
    }
  }
  return {
    rows: unique,
    groups: [...groups.values()].sort((a, b) => b.rows.length - a.rows.length || label(a.pid).localeCompare(label(b.pid))),
    shared: [...shared.values()],
  };
}

export function pairKey(a: string, b: string) {
  return [a, b].sort().join('\n');
}
export interface CopyPair {
  main: string
  copy: string
  reason: '远程地址相同' | '共用 Git 目录' | '包含相同提交'
  /** False when both projects already have copies, so neither can become a copy of the other. */
  mergeable: boolean
}

/**
 * Unrelated projects that share history: copies of one repository, or a project derived from another.
 * Commit accounting stays per project (ADR 0001, 0007) until the user records which relation applies.
 * The project with more commits in range is proposed as the main project.
 */
export function copyPairs(
  projects: readonly Pick<Project, 'id' | 'name' | 'remote' | 'common' | 'enabled' | 'link' | 'upstream'>[],
  overlaps: readonly SharedCommits[],
  separate: readonly string[],
  commits: (id: string) => number,
  inScope: (id: string) => boolean = () => true,
) {
  const open = projects.filter(p => p.enabled && !p.link && inScope(p.id));
  const hasCopies = (id: string) => projects.some(q => q.link === id);
  // Commits a project shares with any ancestor on its upstream chain are already excluded there.
  const derives = (p: Pick<Project, 'upstream'>, ancestor: string) => !!p.upstream && upstreamCycle(projects, ancestor, p.upstream);
  const dismissed = new Set(separate);
  const pairs = new Map<string, CopyPair>();
  const add = (a: string, b: string, reason: CopyPair['reason']) => {
    const key = pairKey(a, b);
    const [pa, pb] = [a, b].map(id => open.find(p => p.id === id));
    if (a === b || dismissed.has(key) || pairs.has(key) || !pa || !pb || derives(pa, b) || derives(pb, a))
      return;
    const name = (id: string) => projects.find(p => p.id === id)!.name;
    let [main, copy] = [a, b].sort((x, y) => commits(y) - commits(x) || name(x).localeCompare(name(y)));
    // A project that already has copies can only stay a main project.
    if (hasCopies(copy))
      [main, copy] = [copy, main];
    pairs.set(key, { main, copy, reason, mergeable: !hasCopies(copy) });
  };
  for (const [i, p] of open.entries()) {
    for (const q of open.slice(i + 1)) {
      if (p.remote && p.remote === q.remote)
        add(p.id, q.id, '远程地址相同');
      else if (p.common && p.common === q.common)
        add(p.id, q.id, '共用 Git 目录');
    }
  }
  for (const { main, copies } of overlaps) {
    for (const copy of copies)
      add(main, copy, '包含相同提交');
  }
  return [...pairs.values()];
}
