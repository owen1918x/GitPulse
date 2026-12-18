import type { Service } from './service';
import type { createTray } from './tray';
import { app } from 'electron';

import { finishHandoff } from './handoff';

export function attachLifecycle(
  service: Service,
  shell: ReturnType<typeof createTray>,
  testing: boolean,
  dispose: () => void,
) {
  let closing = false;
  if (!testing) {
    app.on('second-instance', shell.home);
    app.on('activate', shell.home);
  }
  app.on('before-quit', (event) => {
    event.preventDefault();
    if (closing)
      return;
    closing = true;
    dispose();

    shell.tray.destroy();

    const fallback = setTimeout(() => app.exit(1), 5000);
    fallback.unref();
    void service.close().then(finishHandoff).then(
      () => app.exit(0),
      () => app.exit(1),
    );
  });
}
