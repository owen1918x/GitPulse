import type { Store } from '@gitpulse/database';
import type { Note } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const idSchema = z.object({ id: z.uuid() });
export function registerNotes(app: FastifyInstance, store: Store) {
  app.post('/api/notes/save', (req) => {
    const n: Note = z
      .object({
        id: z.union([z.uuid(), z.literal('')]),
        date: z.iso.date(),
        time: z.iso.time({ precision: -1 }),
        category: z.string().trim().min(1).max(100),
        pid: z.string(),
        text: z.string().trim().min(1).max(10000),
      })
      .parse(req.body);
    n.id ||= randomUUID();
    store.put('note', n.id, n);
    return n;
  });
  app.post('/api/notes/delete', (req) => {
    store.remove('note', idSchema.parse(req.body).id);
    return { ok: true };
  });
}
