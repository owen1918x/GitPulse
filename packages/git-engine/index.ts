import type { Store } from '@gitpulse/database';
import type { Config, Project } from '@gitpulse/shared';
import { bounds, day, iso } from '@gitpulse/shared';
import { parseISO, subDays } from 'date-fns';
import { digest, ensureRepo, fetchAll, git, lines, readBatch, readRefs } from './git';

export { diff, gitVersion, scan, workspace } from './git';
export { stats, visitStats } from './stats';

function cutoff(c: Config) {
  if (c.since === '0')
    return 0;
  const today = day(Date.now(), c.zone);
  const start = /^\d+$/.test(c.since) ? iso(subDays(parseISO(today), +c.since - 1)) : c.since;
  const ts = bounds(start, start, c.zone)[0];
  if (!Number.isFinite(ts) || start > today)
    throw new Error('索引起始日期无效');
  return ts;
}

// Multiple worktrees share a ref store. Queue fetch and activation for that
// store so concurrent jobs cannot race on remote-tracking refs or staging rows.
const queues = new Map<string, Promise<void>>();
export async function sync(
  store: Store,
  p: Project,
  progress: (s: string) => Promise<void>,
  rebuild = false,
) {
  const common = p.common || p.path;
  const key = process.platform === 'win32' ? common.toLowerCase() : common;
  const previous = queues.get(key) || Promise.resolve();
  const pending = previous
    .catch(() => {})
    .then(() => indexRepository(store, store.get<Project>('project', p.id) ?? p, progress, rebuild));
  queues.set(key, pending);
  try {
    await pending;
  }
  finally {
    if (queues.get(key) === pending)
      queues.delete(key);
  }
}
async function indexRepository(
  store: Store,
  p: Project,
  progress: (s: string) => Promise<void>,
  rebuild = false,
) {
  const current = () => store.get<Project>('project', p.id) ?? p;
  const temp = `rebuild:${p.id}`;
  const repo = rebuild ? temp : p.id;
  const removeStage = () => store.db.prepare('delete from commits where repo=?').run(temp);
  try {
    await progress('检查项目');
    await ensureRepo(p.path);
    const errors = await fetchAll(p, progress);
    const refs = await readRefs(p.path);
    const [branch, latest, shallow, detached] = await Promise.all([
      git(p.path, ['symbolic-ref', '--short', 'HEAD']).catch(() => '(detached)'),
      git(p.path, ['log', '-1', '--format=%aI', '--branches', '--remotes']),
      git(p.path, ['rev-parse', '--is-shallow-repository']),
      git(p.path, ['rev-parse', '--verify', 'HEAD']).catch(() => ''),
    ]);
    if (shallow.trim() === 'true')
      errors.push('浅克隆，部分历史可能不可用');
    const selected = p.selected.length ? p.selected : [...refs.keys()];
    const tips = new Set<string>();
    for (const name of selected) {
      const hash = refs.get(name);
      if (hash)
        tips.add(hash);
      else errors.push(`分支已失效 ${name}`);
    }
    if (!p.selected.length && detached.trim())
      tips.add(detached.trim());
    // Preserve previously indexed days when the rolling window advances.
    const start
      = !rebuild && p.signature ? Math.min(p.start, cutoff(store.config)) : cutoff(store.config);
    const signature = digest(JSON.stringify([start, shallow.trim(), ...[...tips].sort()]));
    const patch = {
      branch: branch.trim(),
      latest: latest.trim(),
      refs: [...refs.keys()],
      start,
      signature,
      error: errors.join('；'),
    };
    const result = () => {
      const state = current();
      if (p.path !== state.path || JSON.stringify(p.selected) !== JSON.stringify(state.selected))
        throw new Error('索引期间项目设置已改变，请重新同步');
      return { ...state, ...patch, last: errors.length ? state.last : Date.now() };
    };
    if (!rebuild && p.signature === signature && shallow.trim() !== 'true') {
      store.put('project', p.id, result());
      return;
    }
    if (!tips.size && errors.length)
      throw new Error(patch.error);
    await progress('检索分支历史');
    // --since uses the committer date and may cut off older ancestry; compare
    // author times explicitly. Only new hashes need costly diff processing.
    const reachable = new Set<string>();
    if (tips.size) {
      const raw = await git(p.path, ['log', '--format=%H %at', '--stdin'], `${[...tips].join('\n')}\n`);
      for (const row of lines(raw)) {
        const [hash, ts] = row.split(' ');
        if (+ts >= start)
          reachable.add(hash);
      }
    }
    if (rebuild)
      removeStage();
    const pending = new Set(reachable);
    if (!rebuild) {
      for (const r of store.db.prepare('select hash from commits where repo=?').iterate(p.id))
        pending.delete(String(r.hash));
    }
    const hashes = [...pending];
    async function index(batch: string[]) {
      let records;
      try {
        records = await readBatch(p.path, batch);
      }
      catch (err) {
        if (batch.length === 1 || !(err instanceof Error) || !err.message.includes('单批限制'))
          throw err;
        const middle = Math.ceil(batch.length / 2);
        await index(batch.slice(0, middle));
        await index(batch.slice(middle));
        return;
      }
      store.saveBatch(repo, records);
    }
    for (let i = 0; i < hashes.length; i += 200) {
      await progress(`解析提交 ${i}/${hashes.length}`);
      await index(hashes.slice(i, i + 200));
    }
    await progress(`更新索引 ${reachable.size} 条`);
    const updated = result();
    if (!rebuild) {
      store.transaction(() => {
        // Change only hashes whose reachability changed since the last sync.
        const mark = store.db.prepare('update commits set active=? where repo=? and hash=?');
        const stale: string[] = [];
        for (const row of store.db
          .prepare('select hash from commits where repo=? and active=1')
          .iterate(p.id)) {
          if (!reachable.delete(String(row.hash)))
            stale.push(String(row.hash));
        }
        for (const hash of stale) mark.run(0, p.id, hash);
        for (const hash of reachable) mark.run(1, p.id, hash);
        store.put('project', p.id, updated);
      });
    }
    else {
      store.transaction(() => {
        store.db.prepare('delete from commits where repo=?').run(p.id);
        store.db.prepare('update commits set repo=?,active=1 where repo=?').run(p.id, temp);
        store.put('project', p.id, updated);
      });
    }
  }
  catch (err) {
    const error = err instanceof Error ? err.message : '同步失败';
    store.put('project', p.id, { ...current(), error });
    throw err;
  }
  finally {
    if (rebuild)
      removeStage();
  }
}
