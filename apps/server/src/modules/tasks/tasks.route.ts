import type { FastifyInstance } from 'fastify';
import type { Context } from '../../config/context';
import { z } from 'zod';

export function registerTasks(app: FastifyInstance, { jobs }: Context) {
  app.get('/api/events', (req, res) => {
    res.hijack();
    res.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });
    const send = () => res.raw.write(`data: ${JSON.stringify([...jobs.tasks.values()])}\n\n`);
    send();
    jobs.listeners.add(send);
    const timer = setInterval(() => res.raw.write(': ping\n\n'), 15000);
    req.raw.on('close', () => {
      clearInterval(timer);
      jobs.listeners.delete(send);
    });
  });
  app.post('/api/sync', async (req) => {
    const { ids, rebuild } = z
      .object({ ids: z.array(z.string()).default([]), rebuild: z.boolean().default(false) })
      .parse(req.body);
    // Clients send an empty list to mean every project.
    void jobs.synchronize(ids.length ? ids : undefined, rebuild);
    return { ok: true };
  });
  app.post('/api/task', async (req) => {
    const { id, action } = z
      .object({ id: z.string(), action: z.enum(['pause', 'resume', 'cancel']) })
      .parse(req.body);
    const task = jobs.tasks.get(id);
    if (task) {
      task.paused = action === 'pause';
      if (action === 'cancel')
        jobs.abort.get(id)?.abort();
      jobs.emit();
    }
    return { ok: true };
  });
}
