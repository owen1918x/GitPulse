interface Worker {
  ready: Promise<number>
  close: () => Promise<void>
  terminate: () => Promise<void>
}

// Schedule each call against exactly one worker. An API write must never be replayed.
export function reloadable<T extends Worker>(start: () => T) {
  const active = new Set<Promise<unknown>>();
  let closing: Promise<void> | undefined;
  let current = start();
  let ready = current.ready;

  async function run<R>(operation: (worker: T) => Promise<R>) {
    if (closing)
      throw new Error('后台服务正在退出');
    await ready;
    if (closing)
      throw new Error('后台服务正在退出');
    const response = operation(current);
    active.add(response);
    try {
      return await response;
    }
    finally {
      active.delete(response);
    }
  }

  function restart() {
    if (closing)
      return closing;
    // An unsuccessful startup has already terminated its worker. Allow a later
    // build to recover without closing that worker a second time.
    ready = ready.then(async () => {
      await Promise.allSettled(active);
      await current.close();
    }, () => {}).then(() => {
      if (closing)
        throw new Error('后台服务正在退出');
      current = start();
      return current.ready;
    });
    return ready;
  }

  function close(force = false) {
    closing ??= ready.then(() => force ? current.terminate() : current.close(), () => {});
    return closing;
  }
  return {
    get ready() { return ready; },
    run,
    restart,
    close,
  };
}
