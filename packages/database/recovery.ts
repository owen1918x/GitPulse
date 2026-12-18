import type { Store } from './index';

// The HTTP development server and the desktop worker may use the same database.
function stillRunning(pid: number | undefined) {
  if (!pid || !Number.isSafeInteger(pid) || pid < 1)
    return false;
  try {
    process.kill(pid, 0);
    return true;
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export function recoverInterrupted(store: Store, restoring: boolean) {
  store.transaction(() => {
    for (const task of store.all<{ id: string, name: string, pid: number }>('activeTask')) {
      if (!restoring && stillRunning(task.pid))
        continue;
      store.log('失败', `${task.name} · 后台服务中断（${task.id}）`);
      store.remove('activeTask', task.id);
    }
    // Preserve the original snapshot and the sent hash. The remote side may have accepted it.
    const pending = store.db.prepare(`
      SELECT id FROM entries WHERE kind='report' AND json_extract(value, '$.delivery')='发送中'
    `).all();
    for (const row of pending) {
      const id = String(row.id);
      if (!restoring && stillRunning(store.get<number>('sendingProcess', id)))
        continue;
      store.db.prepare(`
        UPDATE entries SET value=json_set(value, '$.delivery', '结果待核实')
        WHERE kind='report' AND id=?
      `).run(id);
      store.remove('sendingProcess', id);
      store.log('Slack', `报告 ${id} 发送中断，请核对频道，未自动重发`);
    }
  });
}
