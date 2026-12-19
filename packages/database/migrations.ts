import type { DatabaseSync } from 'node:sqlite';
import { parseSavedConfig } from '@gitpulse/shared';
import { sql } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';

const dialect = new SQLiteSyncDialect();
export function migrate(db: DatabaseSync, restoring: boolean, backup: () => void) {
  const version = Number(db.prepare('pragma user_version').get()?.user_version);
  if (version > 3)
    throw new Error('数据库版本过高');
  const hasRollups = db.prepare('select count(*) as n from sqlite_master where name in (\'stat_rollups\',\'invalidate_rollup_insert\',\'invalidate_rollup_delete\',\'invalidate_rollup_update\')').get()?.n === 4;
  if (version === 3 && hasRollups) {
    if (restoring)
      db.exec('DELETE FROM stat_rollups');
    return;
  }
  if (version && !restoring)
    backup();
  if (!version && db.prepare('select name from sqlite_master where type=\'table\'').get())
    throw new Error('无法识别现有数据库，已停止升级');
  db.exec('BEGIN IMMEDIATE');
  try {
    migrateTables(db, version);
    const row = db.prepare('select value from entries where kind=\'config\' and id=\'main\'').get();
    if (version > 0 && version < 3) {
      const c = parseSavedConfig(row ? JSON.parse(String(row.value)) : undefined);
      c.reviewPeople = true;
      // Legacy team assignments also wrote display names. A match cannot prove a merge.
      for (const [email, alias] of Object.entries(c.aliases))
        alias.id ||= email;
      if (c.me && !c.meId) {
        const possible = new Set<string>();
        for (const [email, alias] of Object.entries(c.aliases)) {
          if (email === c.me || alias.name === c.me)
            possible.add(alias.id || email);
        }
        for (const author of db.prepare('select distinct author,email from commits where active=1').iterate()) {
          const email = String(author.email);
          const alias = Object.hasOwn(c.aliases, email) ? c.aliases[email] : undefined;
          if (email === c.me || (alias?.name || author.author) === c.me)
            possible.add(alias?.id || email);
        }
        if (possible.size === 1 && !possible.has('')) {
          c.meId = [...possible][0];
        }
        else {
          c.me = '';
          c.defaultScope = 'unresolved';
        }
      }
      if (c.meId && !c.following.includes(c.meId))
        c.following.push(c.meId);
      if (c.auto && !c.meId) {
        c.auto = false;
        c.autoAI = false;
        c.changes.unshift('原定时日报人员范围待确认，已暂停');
      }
      db.prepare('insert or replace into entries(kind,id,value) values(\'config\',\'main\',?)').run(JSON.stringify(c));
    }
    db.exec('PRAGMA user_version=3;COMMIT');
  }
  catch (error) {
    if (db.isTransaction)
      db.exec('ROLLBACK');
    throw error;
  }
}
function migrateTables(db: DatabaseSync, version: number) {
  if (version === 0) {
    const migration = dialect.sqlToQuery(sql`
 CREATE TABLE entries(kind TEXT,id TEXT,value TEXT,PRIMARY KEY(kind,id));
 CREATE TABLE commits(repo TEXT,hash TEXT,ts INTEGER,author TEXT,email TEXT,subject TEXT,mer INTEGER,files TEXT,patch TEXT,active INTEGER,PRIMARY KEY(repo,hash));
 CREATE INDEX times ON commits(repo,active,ts);
 CREATE TABLE logs(time INTEGER,type TEXT,message TEXT);
 PRAGMA user_version=1;
`);
    db.exec(migration.sql);
  }
  if (version < 2) {
    db.exec(
      dialect.sqlToQuery(sql`
 DROP INDEX IF EXISTS authors;
 CREATE INDEX authors_active ON commits(active,email,author);
 PRAGMA user_version=2;
`).sql,
    );
  }
  // Disposable derivatives only. Older clients still invalidate these via SQLite.
  const installed = db.prepare(`
    SELECT count(*) AS n FROM sqlite_master
    WHERE (type='table' AND name='stat_rollups')
      OR (type='trigger' AND tbl_name='commits' AND name IN (
        'invalidate_rollup_insert', 'invalidate_rollup_delete', 'invalidate_rollup_update'
      ))
  `).get()?.n === 4;
  if (installed)
    return;
  db.exec(dialect.sqlToQuery(sql`
    CREATE TABLE IF NOT EXISTS stat_rollups(
      repo TEXT, kind TEXT, signature TEXT, summary TEXT, detail TEXT,
      PRIMARY KEY(repo, kind)
    ) WITHOUT ROWID;
    CREATE TRIGGER IF NOT EXISTS invalidate_rollup_insert AFTER INSERT ON commits BEGIN
      DELETE FROM stat_rollups WHERE repo=NEW.repo;
    END;
    CREATE TRIGGER IF NOT EXISTS invalidate_rollup_delete AFTER DELETE ON commits BEGIN
      DELETE FROM stat_rollups WHERE repo=OLD.repo;
    END;
    CREATE TRIGGER IF NOT EXISTS invalidate_rollup_update AFTER UPDATE ON commits BEGIN
      DELETE FROM stat_rollups WHERE repo IN (OLD.repo, NEW.repo);
    END;
    DELETE FROM stat_rollups;
  `).sql);
}
