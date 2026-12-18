import { parentPort, workerData } from 'node:worker_threads';
import { parseStats } from './numstat.ts';

if (!parentPort || typeof workerData !== 'string')
  throw new Error('索引解析参数无效');
parentPort.postMessage(parseStats(workerData));
