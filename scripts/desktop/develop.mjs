import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { watch } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import process from 'node:process';
import electron from 'electron';
import { createServer } from 'vite';
import { refreshQueue } from './dev-refresh.mjs';

const dir = resolve('.local/dev-build/application');
// electron-vite sets NODE_ENV=production globally. Keep that out of Vite's Vue optimizer.
async function compile(mode) {
  const compiler = spawn(process.execPath, ['scripts/desktop/dev-compile.mjs', mode, dir], { stdio: 'inherit' });
  const [status] = await once(compiler, 'exit');
  if (status !== 0)
    throw new Error('开发构建失败，修复后请再次保存');
}
const home = resolve('.local/dev-desktop');

async function renderer(port, token) {
  const server = await createServer({
    root: resolve('apps/web'),
    cacheDir: resolve('.local/dev-build/vite-dev'),
    plugins: [{
      name: 'gitpulse-desktop',
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (req.headers['x-gitpulse-dev'] !== token || req.url?.startsWith('/api/')) {
            res.writeHead(403).end();
            return;
          }
          next();
        });
      },
    }],
    server: {
      port,
      strictPort: true,
      host: '127.0.0.1',
      hmr: { host: '127.0.0.1', clientPort: port, protocol: 'ws' },
    },
  });
  await server.listen();
  return server;
}

export async function develop(args) {
  const port = Number(process.env.GITPULSE_DEV_PORT || 5174);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('GITPULSE_DEV_PORT 必须为 1 到 65535 的整数');
  const token = randomUUID();
  process.env.GITPULSE_HOME = home;
  process.env.NODE_ENV = 'development';
  const vite = await renderer(port, token);
  const watchers = [];
  let child;
  let closing = false;
  const builds = refreshQueue(refresh, error => console.error(error));
  let restarting = false;

  function launch() {
    child = spawn(electron, [dir, `--user-data-dir=${join(home, 'profile')}`, ...args], {
      stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
      env: { ...process.env, GITPULSE_DEV_PORT: String(port), GITPULSE_DEV_TOKEN: token },
    });
    child.once('exit', (code) => {
      if (!restarting)
        void stop(code ?? 1);
    });
    child.once('error', (error) => {
      console.error(error);
      void stop(1);
    });
    console.log('[desktop] 开发窗口 PID', child.pid);
  }
  async function stop(code = 0) {
    if (closing)
      return;
    closing = true;
    process.exitCode = code;
    builds.close();
    for (const watcher of watchers) watcher.close();
    if (child?.connected)
      child.send('quit');
    await vite.close();
  }
  async function refresh(changes) {
    await compile(changes.has('main') || changes.has('preload') ? 'desktop' : 'service');
    if (closing)
      return;
    if (!child) {
      launch();
      return;
    }
    if (!child.connected)
      return;
    if (changes.has('main')) {
      restarting = true;
      try {
        const exited = once(child, 'exit');
        child.send('quit');
        await exited;
      }
      finally {
        restarting = false;
      }
      if (!closing)
        launch();
    }
    else {
      if (changes.has('service'))
        await writeFile(join(dir, 'service.reload'), randomUUID());
      if (changes.has('preload'))
        child.send('preload');
    }
    console.log('[desktop] 已更新', ...changes);
  }
  try {
    for (const root of ['apps/desktop/src', 'apps/server/src', 'packages']) {
      watchers.push(watch(root, { recursive: true }, (_, file) => builds.changed(root, file)));
    }
    process.once('SIGINT', () => void stop());
    process.once('SIGTERM', () => void stop());
    if (process.connected)
      process.once('disconnect', () => void stop());
    await builds.start();
  }
  catch (error) {
    await stop(1);
    throw error;
  }
}
