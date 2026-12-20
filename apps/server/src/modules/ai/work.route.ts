import type { Store } from '@gitpulse/database';
import type { SecretStore } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { createWorkAssistant } from './work.service';

export function registerWorkAI(app: FastifyInstance, store: Store, vault: SecretStore) {
  const { previewWork, run, accept } = createWorkAssistant(store, vault);
  app.post('/api/ai/work/preview', async req => previewWork(req.body));
  app.post('/api/ai/work/run', req => run(req.body));
  app.post('/api/ai/work/apply', async req => accept(req.body));
}
