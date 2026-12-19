import type { Desktop } from './config/context';
import { resolve } from 'node:path';
import { Store } from '@gitpulse/database';
import { day, defaultPeople } from '@gitpulse/shared';
import fastify from 'fastify';
import { schedule } from 'node-cron';
import { registerAI } from './modules/ai/ai.route';
import { registerNotes } from './modules/notes/notes.route';
import { registerProjects } from './modules/projects/projects.route';
import { registerReports } from './modules/reports/reports.route';
import { registerSettings } from './modules/settings/settings.route';
import { registerStatistics } from './modules/statistics/statistics.route';
import { Jobs } from './modules/tasks/jobs';
import { registerTasks } from './modules/tasks/tasks.route';
import { registerWorkspace } from './modules/workspace/workspace.route';
import { registerErrors } from './plugins/errors';
import { localOnly } from './plugins/local-access';
import { registerDocs } from './plugins/openapi';
import { registerWeb } from './plugins/web';
import { Vault } from './services/vault';

export async function buildApplication(
  store: Store,
  port = Number(process.env.GITPULSE_PORT || 43127),
  web = resolve('dist/web'),
  desktop?: Desktop,
) {
  const vault = new Vault(store.dir, desktop?.codec);
  const jobs = new Jobs(store, vault);
  const app = fastify({ logger: { level: 'warn' }, bodyLimit: 8 * 1024 * 1024 });

  const context = { store, vault, jobs, desktop };
  localOnly(app, port, !!desktop);
  registerErrors(app);
  registerDocs(app);
  registerSettings(app, context);
  registerTasks(app, context);
  registerProjects(app, context);
  registerWorkspace(app, context);
  registerStatistics(app, context);
  registerAI(app, store, vault);
  registerNotes(app, store);
  registerReports(app, store, vault, async (f, k, m, t) => {
    const report = await jobs.generate(f, k, m, false, t);
    if (!report)
      throw new Error('未生成报告');
    return report;
  });
  await registerWeb(app, web);
  app.addHook('onClose', async () => store.db.close());
  const today = () => day(Date.now(), store.config.zone);
  return {
    app,
    jobs,
    store,
    generate: () =>
      jobs.generate(
        {
          from: today(),
          to: today(),
          ids: [],
          people: defaultPeople(store.config),
          team: '',
          group: '',
          tag: '',
        },
        '日报',
        '提交',
      ),
  };
}

/** Only the executable host opens a socket or starts periodic jobs. */
export async function start(
  port = Number(process.env.GITPULSE_PORT || 43127),
  web = resolve('dist/web'),
  desktop?: Desktop,
  embedded = false,
) {
  const store = new Store();
  const instance = await buildApplication(store, port, web, desktop);
  const { app, jobs } = instance;
  const tick = () => jobs.tick().catch(e => store.log('失败', String(e).slice(0, 200)));
  try {
    if (embedded)
      await app.ready();
    else await app.listen({ port, host: '127.0.0.1' });
  }
  catch (error) {
    await app.close();
    throw error;
  }
  const timer = schedule('* * * * *', tick);
  app.server.once('close', () => void timer.destroy());
  void tick();
  return { ...instance, stopTimer: () => timer.destroy() };
}
