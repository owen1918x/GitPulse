import type { Store } from '@gitpulse/database';
import type { FastifyInstance } from 'fastify';
import { stats } from '@gitpulse/git-engine';
import { readBoard } from '@gitpulse/report-engine/workday';
import { filterSchema, workAction } from '@gitpulse/shared';
import { z } from 'zod';
import { changeWork } from './work.service';

const change = z.object({
  filter: filterSchema,
  version: z.string().length(64),
  action: workAction,
});
export function registerWork(app: FastifyInstance, store: Store) {
  app.post(
    '/api/work/list',
    async req => readBoard(store, filterSchema.parse(req.body), stats).view,
  );
  app.post('/api/work/change', async (req) => {
    const { filter, version, action } = change.parse(req.body);
    changeWork(store, filter, version, action);
    return { ok: true };
  });
}
