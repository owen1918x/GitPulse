import type { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';

const dialect = new SQLiteSyncDialect();
export function migrate(db: DatabaseSync, restoring: boolean, backup: () => void) {
  const version = Number(db.prepare('pragma user_version').get()?.user_version);
  if (version > 2)
    throw new Error('数据库版本过高');
  if (version === 0) {
    if (db.prepare('select name from sqlite_master where type=\'table\'').get())
      backup();
    const migration = dialect.sqlToQuery(sql`
 BEGIN;
 CREATE TABLE entries(kind TEXT,id TEXT,value TEXT,PRIMARY KEY(kind,id));
 CREATE TABLE commits(repo TEXT,hash TEXT,ts INTEGER,author TEXT,email TEXT,subject TEXT,mer INTEGER,files TEXT,patch TEXT,active INTEGER,PRIMARY KEY(repo,hash));
 CREATE INDEX times ON commits(repo,active,ts);
 CREATE TABLE logs(time INTEGER,type TEXT,message TEXT);
 PRAGMA user_version=1;
 COMMIT;`);
    db.exec(migration.sql);
  }
  if (version < 2) {
    if (version === 1 && !restoring)
      backup();
    db.exec(
      dialect.sqlToQuery(sql`
 BEGIN;
 DROP INDEX IF EXISTS authors;
 CREATE INDEX authors_active ON commits(active,email,author);
 PRAGMA user_version=2;
 COMMIT;`).sql,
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
  if (installed) {
    if (restoring)
      db.exec('DELETE FROM stat_rollups');
    return;
  }
  // v1 upgrades already backed up the original database above.
  if (version === 2 && !restoring)
    backup();
  db.exec(dialect.sqlToQuery(sql`
    BEGIN IMMEDIATE;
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
    COMMIT;
  `).sql);
}
