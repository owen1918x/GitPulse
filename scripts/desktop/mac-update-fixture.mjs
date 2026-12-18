// Appended only to the disposable old client's entry point. A rollback relaunch
// does not carry --exercise-update and must not start another upgrade.
import { readFileSync as readFixture, writeFileSync as writeFixture } from 'node:fs';
import { join as joinFixture } from 'node:path';
import fixtureProcess from 'node:process';
import { app as fixtureApp, net as fixtureNet } from 'electron';

if (fixtureProcess.argv.includes('--exercise-update')) {
  const read = name => readFixture(joinFixture(fixtureProcess.env.GITPULSE_HOME, name));
  const { online, version, note } = JSON.parse(read('fixture.json'));
  if (!online)
    fixtureNet.fetch = async url => new Response(read(url.endsWith('.json') ? 'manifest' : 'image.dmg'));
  fixtureApp.once('browser-window-created', (_, win) => {
    win.webContents.once('did-finish-load', async () => {
      try {
        const run = script => win.webContents.executeJavaScript(script);
        const deadline = Date.now() + 90000;
        let target;
        do {
          try {
            target = await run('window.gitpulseDesktop.update(\'check\')');
          }
          catch (error) {
            if (!online || Date.now() >= deadline)
              throw error;
          }
          if (!online || target === version)
            break;
          await new Promise(resolve => setTimeout(resolve, 5000));
        } while (Date.now() < deadline);
        if (target !== version || !(await run('window.gitpulseDesktop.health()')).autoInstall)
          throw new Error('No compatible update');
        const body = { id: '', date: '2026-01-01', time: '09:00', category: 'test', pid: '', text: note };
        const options = {
          method: 'POST',
          headers: { 'x-gitpulse': '1', 'content-type': 'application/json' },
          body: JSON.stringify(body),
        };
        if (!await run(`fetch('/api/notes/save', ${JSON.stringify(options)}).then(r => r.ok)`))
          throw new Error('Failed to save test note');
        await run('window.gitpulseDesktop.update(\'install\')');
      }
      catch (error) {
        writeFixture(joinFixture(fixtureProcess.env.GITPULSE_HOME, 'failure'), String(error));
        fixtureApp.quit();
      }
    });
  });
}
