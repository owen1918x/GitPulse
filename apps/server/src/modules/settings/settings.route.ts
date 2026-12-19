import type { FastifyInstance } from 'fastify';
import type { Context } from '../../config/context';
import { agents } from '@gitpulse/ai-provider';
import { gitVersion } from '@gitpulse/git-engine';
import { compileRule } from '@gitpulse/git-engine/rules';
import { configSchema, ruleSchema } from '@gitpulse/shared';
import { z } from 'zod';
import { registerPlans } from '../tasks/plan';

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
      removedProjects: store.all('removed'),
      pastProjects: store.all('past-project'),
      notes: store.notes,
      reports: store.reportSummaries(),
      logs: store.logs,
      aiCalls: store.aiCalls,
      tasks: [...jobs.tasks.values()],
      desktop: !!desktop,
      startup: await desktop?.isEnabled(),
      backups: store.list(),
    };
  });
  app.post('/api/rule-preview', async (req) => {
    const rule = ruleSchema.parse(req.body);
    const match = compileRule(rule);
    const projects = store.projects;
    const selected = new Set(projects.filter(p => p.enabled && !p.link && (!rule.projects.length || rule.projects.includes(p.id))).map(p => p.id));
    const sources = projects.filter(p => p.enabled && p.signature && selected.has(p.link || p.id))
      .sort((a, b) => Number(!!a.link) - Number(!!b.link))
      .map(p => [p.id, p.link || p.id]);
    // Resolve duplicate hashes before matching, with the same primary precedence as statistics.
    const preview = store.db.prepare(`
      select subject,author,email from (
        select subject,author,email,ts,
          row_number() over (partition by json_extract(s.value,'$[1]'),hash order by s.key) as priority
        from json_each(?) s join commits on repo=json_extract(s.value,'$[0]') where active=1
      ) where priority=1 order by ts desc
    `);
    let count = 0;
    const samples: string[] = [];
    for (const row of preview.iterate(JSON.stringify(sources))) {
      if (!match(String(row.subject), String(row.author), String(row.email)))
        continue;
      count++;
      if (samples.length < 3)
        samples.push(String(row.subject));
    }
    return { count, samples };
  });
  app.post('/api/config', async (req) => {
    const c = configSchema.parse(req.body);
    const old = store.config;
    for (const rule of c.rules)compileRule(rule);
    const groups = { 提交过滤: ['rules', 'merges', 'smart', 'ignore', 'bots', 'overrides', 'includeBots', 'keep'], 人员范围: ['me', 'meId', 'defaultScope', 'aliases', 'collections', 'following', 'ignored'], 统计时区: ['zone'] } as const;
    const changed = Object.entries(groups).filter(([,keys]) => keys.some(k => JSON.stringify(old[k]) !== JSON.stringify(c[k]))).map(([label]) => label);
    c.changes = changed.length ? [`${new Date().toLocaleString('zh-CN', { timeZone: c.zone })} · ${changed.join('、')}`, ...old.changes].slice(0, 20) : old.changes;
    // Only the dedicated Slack endpoint may change these fields after validating the webhook.
    c.slack = old.slack;
    c.target = old.target;
    store.transaction(() => {
      registerPlans(store, c, old);
      if (!old.auto && c.auto)
        jobs.enableDaily(c);
      store.put('config', 'main', c);
    });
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
