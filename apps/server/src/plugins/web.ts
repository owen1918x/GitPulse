import type { FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import serve from '@fastify/static';

export async function registerWeb(app: FastifyInstance, web: string) {
  if (web && existsSync(join(web, 'index.html'))) {
    await app.register(serve, { root: web });
    app.setNotFoundHandler((req, res) =>
      req.method === 'GET' && !req.url.startsWith('/api/')
        ? res.sendFile('index.html')
        : res.code(404).send({ message: '未找到接口' }),
    );
  }
}
