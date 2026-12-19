import type { FastifyInstance } from 'fastify';
import type { Context } from '../../config/context';
import { statisticsSchema } from './statistics.schema';
import { queryStatistics } from './statistics.service';

export function registerStatistics(app: FastifyInstance, { store }: Context) {
  app.post('/api/stats', async req => queryStatistics(store, { excluded: false, ...statisticsSchema.parse(req.body) }));
}
