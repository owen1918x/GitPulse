import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { localOnly } from '../../apps/server/src/plugins/local-access';

const host = '127.0.0.1:4100';
const app = Fastify();
localOnly(app, 4100, true);
app.get('/api/projects/:id/workspace/files/raw', async () => 'image');
app.get('/api/projects/:id/workspace/files/content', async () => 'text');

it('仅同源的媒体请求可以不带本地请求标识', async () => {
  const sameOrigin = { host, 'sec-fetch-site': 'same-origin' };
  const raw = await app.inject({ url: '/api/projects/p/workspace/files/raw?path=a.png', headers: sameOrigin });
  expect(raw.statusCode).toBe(200);
  expect(raw.headers['cache-control']).toBe('no-store');

  const crossSite = await app.inject({ url: '/api/projects/p/workspace/files/raw?path=a.png', headers: { host, 'sec-fetch-site': 'cross-site' } });
  expect(crossSite.statusCode).toBe(403);

  const text = await app.inject({ url: '/api/projects/p/workspace/files/content?path=a.md', headers: sameOrigin });
  expect(text.statusCode).toBe(403);

  const smuggled = await app.inject({ url: '/api/projects/p/workspace/files/content?next=/api/projects/p/workspace/files/raw?', headers: sameOrigin });
  expect(smuggled.statusCode).toBe(403);
});
