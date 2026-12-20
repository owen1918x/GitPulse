import type { Store } from '@gitpulse/database';
import type { Filter, Report, SecretStore as Vault } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { stats } from '@gitpulse/git-engine';
import { exportFile, scope } from '@gitpulse/report-engine';
import { dailyUpdate } from '@gitpulse/report-engine/daily';
import { chosenTemplate, dailyAppendSchema, filterSchema, personalDay, reportKinds } from '@gitpulse/shared';
import { z } from 'zod';
import { registerPolish } from './polish.route';
import { reportVersions } from './reports.service';
import { delivery } from './slack.route';

export type Generate = (filter: Filter, kind: string, mode: string, template: string) => Promise<Report>;
const idSchema = z.object({ id: z.uuid() });
const spec = z.object({
  filter: filterSchema,
  kind: z.enum(reportKinds),
  mode: z.enum(['提交', '数据', 'AI', '事项']),
  inherit: z.uuid().optional(),
  template: z.string().optional(),
});
export function registerReports(
  app: FastifyInstance,
  store: Store,
  vault: Vault,
  generate: Generate,
) {
  const { lookup, edit, transition } = reportVersions(store);
  app.post('/api/reports/daily-preview', (req) => {
    const { id } = idSchema.parse(req.body);
    return dailyUpdate(store, lookup(id), stats);
  });
  app.post('/api/reports/daily-append', (req) => {
    const { id, ...input } = dailyAppendSchema.parse(req.body);
    return store.transaction(() => dailyUpdate(store, lookup(id), stats, input));
  });
  app.post('/api/reports/generate', async (req) => {
    const { filter, kind, mode, inherit, template } = spec.parse(req.body);
    if (kind === '日报' && filter.from !== filter.to)
      throw new Error('日报只能选择一天');
    if (mode === '事项' && (kind !== '日报' || !personalDay(filter, store.config, !store.projects.some(p => p.enabled))))
      throw new Error('按事项仅适用于个人日报');
    const chosen = chosenTemplate(store.config, kind, template);
    const base = inherit ? lookup(inherit) : null;
    if (
      base
      && (scope(base.filter) !== scope(filter)
        || base.filter.from !== filter.from
        || base.filter.to !== filter.to
        || base.kind !== kind)
    ) {
      throw new Error('报告范围已改变，请取消继承');
    }
    const r = await generate(filter, kind, mode, chosen);
    if (base) {
      r.manual = base.manual;
      store.put('report', r.id, r);
    }
    return r;
  });
  app.post('/api/reports/edit', (req) => {
    const { id, body, manual } = idSchema
      .extend({ body: z.string().trim().min(1), manual: z.string() })
      .parse(req.body);
    return edit(id, body, manual);
  });
  app.post('/api/reports/state', (req) => {
    const { id, state } = idSchema
      .extend({ state: z.enum(['已确认', '已归档', '草稿']) })
      .parse(req.body);
    return transition(id, state);
  });
  app.post('/api/reports/export', async (req, reply) => {
    const { id, format } = idSchema
      .extend({ format: z.enum(['xlsx', 'docx', 'md']) })
      .parse(req.body);
    const { type, buffer } = await exportFile(lookup(id), format);
    return reply.type(type).send(buffer);
  });
  registerPolish(app, store, vault, lookup);
  delivery(app, store, vault, lookup);
}
