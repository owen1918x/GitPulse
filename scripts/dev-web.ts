import { resolve } from 'node:path';
import process from 'node:process';
import { createServer } from 'vite';

// Database modules read the home directory at import time.
process.env.GITPULSE_HOME ||= resolve('.local/dev-web');
const port = Number(process.env.GITPULSE_PORT || 43128);
if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 5173)
  throw new Error('请为开发 API 指定 1 到 65535 之间且不同于 5173 的 GITPULSE_PORT');
process.env.GITPULSE_PORT = String(port);

const { start } = await import('../apps/server/src/app');
const service = await start(port, '');
try {
  const vite = await createServer({ root: resolve('apps/web') });
  await vite.listen();
  process.stdout.write(`GitPulse Web 开发模式 · API http://127.0.0.1:${port}\n`);
  vite.printUrls();
}
catch (error) {
  await service.stopTimer();
  await service.app.close();
  throw error;
}
