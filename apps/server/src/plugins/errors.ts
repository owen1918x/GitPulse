import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

export function registerErrors(app: FastifyInstance) {
  app.setErrorHandler((e: Error & { statusCode?: number }, _, res) => {
    res.code(e.statusCode || 400).send({
      message:
        e instanceof z.ZodError
          ? e.issues.map(x => `${x.path.join('.')} ${x.message}`).join('；')
          : e.message.slice(0, 500),
    });
  });
}
