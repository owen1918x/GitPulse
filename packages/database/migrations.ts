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
}
