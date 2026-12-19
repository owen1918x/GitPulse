import type { Row } from './project';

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
