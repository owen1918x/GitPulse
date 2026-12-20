import type { Store } from '@gitpulse/database';
import type { Note } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { deleteNote, saveNote } from './notes.service';
import { registerWork } from './work.route';

const idSchema = z.object({ id: z.uuid() });
export function registerNotes(app: FastifyInstance, store: Store) {
  registerWork(app, store);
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
    return saveNote(store, n);
  });
  app.post('/api/notes/delete', (req) => {
    const { id } = idSchema.parse(req.body);
    deleteNote(store, id);
    return { ok: true };
  });
}
