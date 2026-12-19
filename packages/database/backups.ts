import type { Store } from './index';
import { copyFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { configSchema } from '@gitpulse/shared';

export function listBackups(store: Store) {
  return readdirSync(store.dir)
    .filter(f => /^copy-\d+\.sqlite$/.test(f))
    .sort()
    .reverse();
}
export function backup(store: Store) {
  let stamp = Date.now();
  while (existsSync(join(store.dir, `copy-${stamp}.sqlite`))) stamp++;
  const name = `copy-${stamp}.sqlite`;
  store.db.prepare('vacuum into ?').run(join(store.dir, name));
  const snapshot = new DatabaseSync(join(store.dir, name), { readOnly: true });
  try {
    if (snapshot.prepare('pragma integrity_check').get()?.integrity_check !== 'ok')
      throw new Error('升级前备份校验失败');
  }
  finally { snapshot.close(); }
  for (const f of store.list().slice(store.config.retain)) unlinkSync(join(store.dir, f));
  return name;
}
export function restore(store: Store, name: string, apply: boolean) {
  if (!store.list().includes(name))
    throw new Error('备份不存在');
  const path = join(store.dir, name);
  const db = new DatabaseSync(path, { readOnly: true });
  let info;
  try {
    if (db.prepare('pragma integrity_check').get()?.integrity_check !== 'ok')
      throw new Error('备份损坏');
    if (![1, 2, 3].includes(Number(db.prepare('pragma user_version').get()?.user_version)))
      throw new Error('备份版本不兼容');
    db.prepare('select repo,hash,active,email,author,ts,files from commits limit 0').all();
    db.prepare('select time,type,message from logs limit 0').all();
    const cfg = db.prepare('select value from entries where kind=\'config\' and id=\'main\'').get();
    if (cfg)
      configSchema.parse(JSON.parse(String(cfg.value)));
    info = db.prepare('select kind,count(*) as n from entries group by kind').all();
  }
  finally {
    db.close();
  }
  if (apply && existsSync(path)) {
    const tmp = join(store.dir, 'restore.tmp');
    copyFileSync(path, tmp);
    const previous = store.backup();
    const check = store.db.prepare('pragma wal_checkpoint(truncate)').get();
    if (check?.busy)
      throw new Error('数据库忙，请稍后重试');
    store.db.close();
    try {
      copyFileSync(tmp, store.file);
      store.open(true);
      store.put('config', 'main', {
        ...store.config,
        auto: false,
        plans: store.config.plans.map(p => ({ ...p, enabled: false })),
        slack: false,
        autoAI: false,
        provider: '',
        fallback: '',
        syncEvery: 0,
      });
    }
    catch (error) {
      if (store.db.isOpen)
        store.db.close();
      copyFileSync(join(store.dir, previous), store.file);
      store.open(true);
      throw error;
    }
    finally {
      unlinkSync(tmp);
    }
  }
  return info;
}
