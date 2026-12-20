import type { AiCall, Commit, Config, EventLog, Note, Project, Report } from '@gitpulse/shared';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hasDailyHeader, parseSavedConfig, redactWebhooks } from '@gitpulse/shared';
import { backup, listBackups, restore } from './backups';
import { migrate } from './migrations';
import { recoverInterrupted } from './recovery';

export const home = process.env.GITPULSE_HOME || join(homedir(), '.gitpulse');
export class Store {
  db!: DatabaseSync;
  file: string;
  constructor(public dir = home) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = join(dir, 'data.sqlite');
    this.open();
  }

  open(restoring = false) {
    this.db = new DatabaseSync(this.file);
    try {
      // Allow interleaved repository cursors to reuse up to 16 MiB of SQLite pages.
      this.db.exec('pragma journal_mode=WAL; pragma busy_timeout=5000; pragma cache_size=-16384');
      migrate(this.db, restoring, () => this.backup());
      recoverInterrupted(this, restoring);
    }
    catch (error) {
      // Closing rolls back a partially applied migration and releases the file for recovery.
      this.db.close();
      throw error;
    }
  }

  clearLogs() { this.db.exec('delete from logs; delete from entries where kind=\'ai-call\''); }
  clearIndex() {
    this.transaction(() => {
      this.db.exec('delete from commits; delete from stat_rollups');
      for (const p of this.all<Project>('removed')) this.put('removed', p.id, { ...p, last: 0, signature: '', start: 0, error: '请重建索引' });
      for (const p of this.projects)
        this.put('project', p.id, { ...p, last: 0, signature: '', start: 0, error: '请重建索引' });
    });
  }

  all<T>(kind: string) {
    return this.db
      .prepare('select value from entries where kind=? order by rowid desc')
      .all(kind)
      .map(r => JSON.parse(String(r.value)) as T);
  }

  get<T>(kind: string, id: string) {
    const row = this.db.prepare('select value from entries where kind=? and id=?').get(kind, id);
    return row ? (JSON.parse(String(row.value)) as T) : undefined;
  }

  put(kind: string, id: string, v: unknown) {
    this.db
      .prepare(
        'insert into entries values(?,?,?) on conflict(kind,id) do update set value=excluded.value',
      )
      .run(kind, id, JSON.stringify(v));
  }

  remove(kind: string, id: string) {
    if (kind === 'project')
      this.db.prepare('delete from stat_rollups where repo=?').run(id);
    this.db.prepare('delete from entries where kind=? and id=?').run(kind, id);
  }

  releaseDelivery(reportId: string) {
    const hashes = this.db.prepare('select id from entries where kind=\'sent\' and value=?')
      .all(JSON.stringify(reportId));
    if (hashes.length !== 1)
      throw new Error('无法唯一定位发送记录，请核对备份');
    this.remove('sent', String(hashes[0].id));
  }

  // total_changes covers this connection, data_version covers other writers.
  get changeToken() {
    return this.db.prepare('select total_changes() n, data_version from pragma_data_version').get();
  }

  get config(): Config {
    return parseSavedConfig(this.get('config', 'main'));
  }

  get projects() {
    return this.all<Project>('project');
  }

  // Avoid parsing all historical Excel detail rows into the UI state.
  latestReportVersion(series: string) {
    const row = this.db.prepare(`SELECT max(json_extract(value, '$.version')) AS version
      FROM entries WHERE kind='report' AND json_extract(value, '$.series')=?`).get(series);
    return Number(row?.version ?? 0);
  }

  reportSummaries() {
    return this.db.prepare(`SELECT json_remove(value, '$.details', '$.projectStats', '$.dailyBase') AS value,
      json_extract(value, '$.dailyBase.header') AS header FROM entries WHERE kind='report' ORDER BY rowid DESC`)
      .all()
      .map((row) => {
        const report = JSON.parse(String(row.value)) as Report;
        const header = row.header;
        report.progressStart = report.kind === '日报' && typeof header === 'string' && hasDailyHeader(report.body, header)
          ? header.length
          : undefined;
        return report;
      })
      .sort((a, b) => b.time - a.time);
  }

  get reports() {
    return this.all<Report>('report').sort((a, b) => b.time - a.time);
  }

  get notes() {
    return this.all<Note>('note').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  }

  get logs() {
    return this.db
      .prepare('select * from logs order by rowid desc limit 250')
      .all() as unknown as EventLog[];
  }

  log(type: string, message: string) {
    this.db.prepare('insert into logs values(?,?,?)').run(Date.now(), type, redactWebhooks(message));
  }

  get aiCalls() {
    return this.all<AiCall>('ai-call').sort((a, b) => b.time - a.time);
  }

  recordCall(call: AiCall) {
    this.put('ai-call', call.id, { ...call, error: call.error && redactWebhooks(call.error).slice(0, 300) });
    this.db.exec(`delete from entries where kind='ai-call' and rowid not in
      (select rowid from entries where kind='ai-call' order by rowid desc limit 300)`);
  }

  linkCalls(job: string, report: string) {
    this.db
      .prepare(`update entries set value=json_set(value,'$.report',?) where kind='ai-call' and json_extract(value,'$.job')=?`)
      .run(report, job);
  }

  saveBatch(repo: string, batch: Commit[]) {
    const save = this.db.prepare('insert or ignore into commits values(?,?,?,?,?,?,?,?,?,0)');
    this.transaction(() => {
      for (const c of batch) {
        save.run(
          repo,
          c.hash,
          c.ts,
          c.author,
          c.email,
          c.subject,
          +c.merge,
          JSON.stringify(c.files),
          c.patch,
        );
      }
    });
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('begin immediate');
    try {
      const result = fn();
      this.db.exec('commit');
      return result;
    }
    catch (e) {
      this.db.exec('rollback');
      throw e;
    }
  }

  // Consumes the reachability set so large syncs need no second copy.
  activate(repo: string, reachable: Set<string>, p: Project) {
    this.transaction(() => {
      // Change only hashes whose reachability changed since the last sync.
      const mark = this.db.prepare('update commits set active=? where repo=? and hash=?');
      const stale: string[] = [];
      for (const row of this.db
        .prepare('select hash from commits where repo=? and active=1')
        .iterate(repo)) {
        if (!reachable.delete(String(row.hash)))
          stale.push(String(row.hash));
      }
      for (const hash of stale) mark.run(0, repo, hash);
      for (const hash of reachable) mark.run(1, repo, hash);
      this.put('project', repo, p);
    });
  }

  list(): string[] { return listBackups(this); }
  backup(): string { return backup(this); }
  restore(name: string, apply: boolean) { return restore(this, name, apply); }
}
