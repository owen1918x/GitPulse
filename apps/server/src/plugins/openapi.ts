import type { FastifyInstance } from 'fastify';

export function registerDocs(app: FastifyInstance) {
  const paths: Record<string, unknown> = {};
  app.addHook('onRoute', (route) => {
    if (
      typeof route.url === 'string'
      && route.url.startsWith('/api/')
      && typeof route.method === 'string'
      && route.method !== 'HEAD'
    ) {
      const name = route.url.slice(5);
      paths[route.url] = {
        [route.method.toLowerCase()]: {
          operationId: name.replaceAll('/', '_'),
          tags: [name.split('/')[0]],
          responses: {
            200: { description: '成功' },
            400: { description: '请求参数或操作失败' },
            403: { description: '来源校验失败' },
          },
        },
      };
    }
  });
  app.get('/api/openapi', async () => ({
    openapi: '3.1.0',
    info: { title: 'GitPulse 本地 API', version: '0.1.0' },
    paths,
    security: [{ client: [] }],
    components: {
      securitySchemes: {
        client: {
          type: 'apiKey',
          in: 'header',
          name: 'x-gitpulse',
          description: '值为 1，仅限本机同源',
        },
      },
    },
  }));
}
