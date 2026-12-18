import type { Business, Message, Platform } from './service-contract';
import { Buffer } from 'node:buffer';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { start } from '@gitpulse/server';
import { business, channel, platform } from './service-contract';

if (!process.parentPort)
  throw new Error('独立服务需要由桌面主进程启动');
const port = process.parentPort;
const send = (msg: Message) => port.postMessage(msg);
let service: ReturnType<typeof start>;
const rpc = channel<Platform, Business>(platform, business, send, {
  async ready() {
    const { jobs, app } = await service;
    const emit = () => send({ tasks: [...jobs.tasks.values()] });
    jobs.listeners.add(emit);
    emit();
    return app.server.listening ? 0 : process.pid;
  },
  async request(input) {
    const { app } = await service;
    const res = await app.inject({
      ...input,
      payload: input.payload ? Buffer.from(input.payload) : undefined,
    });
    return {
      statusCode: res.statusCode,
      headers: res.headers,
      rawPayload: Uint8Array.from(res.rawPayload),
    };
  },
  async generate() {
    await (await service).generate();
  },
  async synchronize() {
    await (await service).jobs.synchronize();
  },
  async shutdown() {
    const { jobs, app, stopTimer } = await service;
    await stopTimer();
    for (const controller of jobs.abort.values()) controller.abort();
    await Promise.allSettled(jobs.running.values());
    await app.close();
  },
});
port.on('message', ({ data }) => void rpc.receive(data));
service = start(
  Number(process.argv[2]),
  join(dirname(fileURLToPath(import.meta.url)), 'web'),
  {
    pick: () => rpc.call('pick', undefined),
    startup: enabled => rpc.call('startup', enabled),
    isEnabled: () => rpc.call('isEnabled', undefined),
    codec: {
      isEncryptionAvailable: () => rpc.call('available', undefined),
      encryptString: async value => Buffer.from(await rpc.call('encrypt', value)),
      decryptString: value => rpc.call('decrypt', value),
    },
  },
  true,
);
