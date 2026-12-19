import type { Business, Job, Platform, RequestData } from './service-contract';
import { Buffer } from 'node:buffer';
import { unwatchFile, watchFile } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { app, utilityProcess } from 'electron';
import { recordHealth } from './health';
import { desktop } from './platform';
import { reloadable } from './reloadable';
import { business, channel, platform, taskFrame } from './service-contract';

export type Service = ReturnType<typeof launchService>;
export function launchService(port: number, onCrash: () => void) {
  const jobs = {
    tasks: new Map<string, Job>(),
    listeners: new Set<() => void>(),
  };
  const start = () => startWorker(port, onCrash, jobs);
  if (app.isPackaged || !process.env.GITPULSE_DEV_PORT)
    return start();

  const signal = join(app.getAppPath(), 'service.reload');
  const service = reloadable(start);
  watchFile(signal, { interval: 200, persistent: false }, (current) => {
    if (current.nlink) {
      void service.restart().then(
        () => process.stdout.write('[desktop] 后台服务已重启\n'),
        () => process.stderr.write('[desktop] 后台重启失败，修复后请再次保存\n'),
      );
    }
  });
  return {
    jobs,
    get ready() { return service.ready; },
    synchronize: () => service.run(worker => worker.synchronize()),
    generate: () => service.run(worker => worker.generate()),
    prepareUpdate: () => service.run(worker => worker.prepareUpdate()),
    request: (input: RequestData) => service.run(worker => worker.request(input)),
    terminate: () => {
      unwatchFile(signal);
      return service.close(true);
    },
    close: () => {
      unwatchFile(signal);
      return service.close();
    },
  };
}

function startWorker(port: number, onCrash: () => void, jobs: { tasks: Map<string, Job>, listeners: Set<() => void> }) {
  const root = app.getAppPath();
  const worker = utilityProcess.fork(join(root, 'service-worker.mjs'), [String(port)], {
    serviceName: 'GitPulse service',
    stdio: 'ignore',
  });
  const exited = new Promise<void>(resolve => worker.once('exit', () => resolve()));
  async function terminate() {
    worker.kill();
    await exited;
  }
  const rpc = channel<Business, Platform>(business, platform, msg => worker.postMessage(msg), {
    directory: desktop.directory,
    reveal: desktop.reveal,
    pick: desktop.pick,
    isEnabled: desktop.isEnabled,
    startup(enabled) {
      if (typeof enabled !== 'boolean')
        throw new Error('参数无效');
      desktop.startup(enabled);
    },
    available: () => desktop.codec.isEncryptionAvailable(),
    encrypt: value => Uint8Array.from(desktop.codec.encryptString(value)),
    decrypt: value => desktop.codec.decryptString(Buffer.from(value)),
  });
  let stopping = false;
  let started = false;
  let failed = false;
  function fail() {
    if (stopping || failed)
      return;
    failed = true;
    rpc.close();
    recordHealth('service', 'crash');
    if (started)
      onCrash();
  }
  worker.on('message', (msg: unknown) => {
    const parsed = taskFrame.safeParse(msg);
    if (parsed.success) {
      jobs.tasks = new Map(parsed.data.tasks.map(t => [t.id, t]));
      for (const notify of jobs.listeners) notify();
    }
    else {
      void rpc.receive(msg);
    }
  });
  worker.on('error', fail);
  worker.on('exit', () => {
    fail();
    rpc.close();
  });
  // Dispatch business calls only after the worker acknowledges the ready handshake.
  const ready = rpc.call('ready', undefined).then((pid) => {
    if (!pid || pid === process.pid || pid !== worker.pid || failed)
      throw new Error('后台服务启动失败');
    started = true;
    return pid;
  }).catch(async (error) => {
    await terminate();
    throw error;
  });
  async function call<K extends 'synchronize' | 'generate' | 'prepareUpdate' | 'request'>(op: K, input: Business[K][0]) {
    await ready;
    return rpc.call(op, input);
  }
  return {
    ready,
    jobs,
    terminate,
    synchronize: () => call('synchronize', undefined),
    generate: () => call('generate', undefined),
    prepareUpdate: () => call('prepareUpdate', undefined),
    request: (input: RequestData) => call('request', input),
    async close() {
      stopping = true;
      try {
        await ready;
        if (!failed)
          await rpc.call('shutdown', undefined);
      }
      finally {
        rpc.close();
        await terminate();
      }
    },
  };
}
