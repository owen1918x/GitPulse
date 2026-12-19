import type { FastifyInstance } from 'fastify';
import type { Context } from '../../config/context';
import { filterSchema } from '@gitpulse/shared';
import { z } from 'zod';
import { statisticsSchema } from './statistics.schema';
import { querySharedHistory, queryStatistics } from './statistics.service';

export function registerStatistics(app: FastifyInstance, { store }: Context) {
  app.post('/api/stats', async req => queryStatistics(store, { excluded: false, ...statisticsSchema.parse(req.body) }));
  app.post('/api/stats/shared', async req => querySharedHistory(store, z.object({ filter: filterSchema }).parse(req.body).filter));
}
