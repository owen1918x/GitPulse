import type { Commit } from '@gitpulse/shared';
import { Worker } from 'node:worker_threads';
import { parseStats } from './numstat';

// In source checkouts Node 22 loads the type-strippable TS entry. Both
// production bundles place the independent JS worker beside the main module.
const entry = new URL(
  import.meta.url.endsWith('.ts') ? './git-worker.ts' : './git-worker.mjs',
  import.meta.url,
);
export async function parseBatch(raw: string): Promise<Commit[]> {
  if (!process.env.GITPULSE_FIXTURE_DAY && Buffer.byteLength(raw) < 1024 * 1024)
    return parseStats(raw);
  return new Promise((resolve, reject) => {
    const worker = new Worker(entry, { workerData: raw, env: {}, execArgv: [] });
    let received = false;
    worker.once('message', (records: Commit[]) => {
      received = true;
      resolve(records);
    });
    worker.once('error', reject);
    worker.once('exit', () => {
      if (!received)
        reject(new Error('索引解析线程异常退出'));
    });
  });
}
