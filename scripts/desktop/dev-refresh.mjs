// A failed batch waits for a new save. A save during a build belongs to the
// next batch, even if the file was also part of the running build.
export function refreshQueue(build, onError) {
  let pending = new Set();
  let busy = false;
  let stopped = false;
  let timer;

  async function flush() {
    if (busy || stopped || !pending.size)
      return;
    busy = true;
    const changes = pending;
    pending = new Set();
    try {
      await build(changes);
    }
    catch (error) {
      onError(error);
      const retry = pending.size > 0;
      for (const change of changes) pending.add(change);
      if (!retry)
        return;
    }
    finally {
      busy = false;
    }
    if (pending.size && !stopped)
      schedule();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(flush, 220);
  }

  return {
    start() {
      pending.add('main');
      return flush();
    },
    changed(root, file) {
      if (stopped || !file || !/\.(?:[cm]?[jt]sx?|json)$/.test(file) || file.includes('node_modules'))
        return;
      const path = file.replaceAll('\\', '/');
      const target = root !== 'apps/desktop/src' || path === 'main/service-worker.ts'
        ? 'service'
        : path === 'preload.ts' ? 'preload' : 'main';
      pending.add(target);
      if (!busy)
        schedule();
    },
    close() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
