import type { FastifyInstance } from 'fastify';

// <img>, <video> and EventSource cannot send custom headers.
const headerless = /^\/api\/(?:events$|projects\/[^/?]+\/workspace\/files\/raw\?)/;

export function localOnly(app: FastifyInstance, port: number, desktop: boolean) {
  const host = `127.0.0.1:${port}`;
  app.addHook('onRequest', async (req, reply) => {
    const requested = req.headers.host;
    const local = requested === host || (!desktop && requested === '127.0.0.1:5173');
    const origin = req.headers.origin;
    if (!local || (origin && origin !== `http://${requested}`))
      return reply.code(403).send({ message: '仅允许本机同源请求' });
    reply
      .header('X-Frame-Options', 'DENY')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer');
    if (req.url.startsWith('/api/')) {
      reply.header('cache-control', 'no-store');
      if (
        req.headers['x-gitpulse'] !== '1'
        && !(req.method === 'GET' && headerless.test(req.url) && req.headers['sec-fetch-site'] === 'same-origin')
      ) {
        return reply.code(403).send({ message: '缺少本地请求标识' });
      }
    }
  });
}
