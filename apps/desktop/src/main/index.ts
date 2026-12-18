import process from 'node:process';
import { app, protocol, session } from 'electron';
import { monitorService } from './health';
import { attachLifecycle } from './lifecycle';
import { preparePlatform, reportError } from './platform';
import { setupProbe } from './probe';
import { origin, registerResources } from './protocol';
import { launchService } from './service';

import { createTray } from './tray';
import { createWindows } from './windows';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'gitpulse',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);
preparePlatform();
const probe = setupProbe();

async function boot() {
  const port = Number(process.env.GITPULSE_PORT || 43127);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('GITPULSE_PORT 应为 1 到 65535 的整数');

  const service = launchService(port, () => {
    const error = new Error('后台服务已停止，未完成的任务中断。请重新启动并核对任务及发送结果。');
    if (probe)
      probe.fail(error);
    else reportError(error);
    app.exit(1);
  });
  if (probe && process.argv.includes('--smoke-service-exit')) {
    await service.ready;
    await service.terminate();
    return;
  }
  const local = session.fromPartition('persist:gitpulse');
  const unregister = registerResources(local, service, port);
  let shellTray: ReturnType<typeof createTray>;
  const windows = createWindows(local, !!probe, () => shellTray.tray, service.prepareUpdate);
  monitorService(service.jobs, !!probe, () => windows.open('tasks'));
  shellTray = createTray({
    open: async (path = '/') => {
      await windows.open(path === '/reports' ? 'reports' : path === '/tasks' ? 'tasks' : 'main');
    },
    panel: async () => {
      await windows.open('tray');
    },
    synchronize: () => service.synchronize(),
    generate: () => service.generate(),
  });
  attachLifecycle(service, shellTray, !!probe, () => {
    windows.dispose();
    unregister();
  });
  if (probe) {
    await probe.verify(origin, shellTray, windows, local, await service.ready);
    app.quit();
  }
  else {
    shellTray.home();
    await service.ready;
  }
}

app.on('window-all-closed', () => {});
if (!app.requestSingleInstanceLock()) {
  app.quit();
}
else {
  void app
    .whenReady()
    .then(boot)
    .catch((error: unknown) => {
      if (probe)
        probe.fail(error);
      else reportError(error);
      app.exit(1);
    });
}
