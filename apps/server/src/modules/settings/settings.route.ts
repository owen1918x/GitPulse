import type { FastifyInstance } from 'fastify';
import type { Context } from '../../config/context';
import { agents } from '@gitpulse/ai-provider';
import { gitVersion } from '@gitpulse/git-engine';
import { configSchema } from '@gitpulse/shared';
import { z } from 'zod';

export function registerSettings(app: FastifyInstance, { jobs, store, desktop, vault }: Context) {
  const env = Promise.all([gitVersion().catch(() => ''), agents().catch(() => [])]);
  app.post('/api/state', async () => {
    const [git, detected] = await env;
    return {
      git,
      agents: detected,
      keys: await vault.list(),
      config: store.config,
      projects: store.projects,
      notes: store.notes,
      reports: store.reportSummaries(),
      logs: store.logs,
      tasks: [...jobs.tasks.values()],
      desktop: !!desktop,
      startup: await desktop?.isEnabled(),
      backups: store.list(),
    };
  });
  app.post('/api/config', async (req) => {
    const c = configSchema.parse(req.body);
    const old = store.config;
    // Only the dedicated Slack endpoint may change these fields after validating the webhook.
    c.slack = old.slack;
    c.target = old.target;
    if (!old.auto && c.auto)
      jobs.enableDaily(c);
    store.put('config', 'main', c);
    return { ok: true };
  });
  app.post('/api/startup', async (req) => {
    if (!desktop)
      throw new Error('需要桌面版');
    await desktop.startup(z.boolean().parse(req.body));
    return { ok: true };
  });
  app.post('/api/maintenance', async (req) => {
    const { action, name } = z
      .object({
        action: z.enum(['backup', 'restore', 'preview', 'logs', 'index']),
        name: z.string().default(''),
      })
      .parse(req.body);
    if (action === 'preview')
      return store.restore(name, false);
    if (
      jobs.tasks.size
      || (store.reports.some(r => r.delivery === '发送中') && action === 'restore')
    ) {
      throw new Error('请先等待后台任务完成');
    }
    if (action === 'restore')
      return store.restore(name, true);
    if (action === 'backup')
      return { file: store.backup() };
    if (action === 'logs')
      store.clearLogs();
    if (action === 'index') {
      store.clearIndex();
    }
    return { ok: true };
  });
}
