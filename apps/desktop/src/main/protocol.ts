import type { Session } from 'electron';
import type { Service } from './service';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { app } from 'electron';
import { resource } from './dev-resources';
import { webAsset } from './web-asset';

const policy = 'default-src \'self\'; script-src \'self\' \'wasm-unsafe-eval\'; worker-src \'self\' blob:; style-src \'self\' \'unsafe-inline\'; font-src \'self\' data:; img-src \'self\' data: blob:; connect-src \'self\'; frame-ancestors \'none\'; object-src \'none\'; base-uri \'none\'';
export const origin = 'gitpulse://client';

// Use the same application handlers without binding a network socket.
export function registerResources(session: Session, service: Service, port: number) {
  const subscriptions = new Set<() => void>();
  // Reports can copy selected text. Never grant reads, native filesystem or external launch.
  session.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'clipboard-sanitized-write' && wc.getURL().startsWith(`${origin}/`));
  });
  session.setPermissionCheckHandler(
    (wc, permission) =>
      permission === 'clipboard-sanitized-write' && !!wc?.getURL().startsWith(`${origin}/`),
  );
  session.protocol.handle('gitpulse', async (request) => {
    const url = new URL(request.url);
    const method = request.method;
    if (
      url.host !== 'client'
      || url.username
      || url.password
      || !(method === 'GET' || method === 'POST' || method === 'PUT')
    ) {
      return new Response(null, { status: 403 });
    }
    if (!app.isPackaged && process.env.GITPULSE_DEV_PORT && method === 'GET' && !url.pathname.startsWith('/api/')) {
      return resource(url, policy);
    }
    // Bundled files never need to cross the service IPC boundary.
    const asset = method === 'GET' && webAsset(url.pathname);
    if (asset) {
      const headers = {
        'content-type': asset.type,
        'content-security-policy': policy,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      };
      try {
        const bytes = await readFile(join(app.getAppPath(), 'web', asset.name));
        return new Response(bytes, { headers });
      }
      catch {
        return new Response(null, { status: 404, headers });
      }
    }
    if (url.pathname === '/api/events' && method === 'GET') {
      const jobs = service.jobs;
      const encoder = new TextEncoder();
      let cleanup = () => {};
      const stream = new ReadableStream({
        start(controller) {
          const send = () =>
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify([...jobs.tasks.values()])}\n\n`),
            );
          cleanup = () => {
            jobs.listeners.delete(send);
            subscriptions.delete(cleanup);
            request.signal.removeEventListener('abort', cleanup);
          };
          subscriptions.add(cleanup);
          request.signal.addEventListener('abort', cleanup, { once: true });
          jobs.listeners.add(send);
          send();
        },
        cancel() {
          cleanup();
        },
      });
      return new Response(stream, {
        headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' },
      });
    }
    const response = await service.request({
      method,
      url: url.pathname + url.search,
      headers: {
        'host': `127.0.0.1:${port}`,
        'x-gitpulse': request.headers.get('x-gitpulse') || '',
        // The scheme is only registered on the app session and only serves its own windows.
        'sec-fetch-site': 'same-origin',
        'content-type': request.headers.get('content-type') || undefined,
      },
      payload: method === 'POST' || method === 'PUT' ? Buffer.from(await request.arrayBuffer()) : undefined,
    });
    const headers = new Headers();
    for (const name of [
      'content-type',
      'content-disposition',
      'cache-control',
      'x-content-type-options',
    ]) {
      const value = response.headers[name];
      if (value)
        headers.set(name, String(value));
    }
    const own = response.headers['content-security-policy'];
    headers.set('Content-Security-Policy', own ? `${policy}; ${own}` : policy);
    return new Response(response.statusCode === 204 ? null : new Uint8Array(response.rawPayload), {
      headers,
      status: response.statusCode,
    });
  });
  return () => {
    for (const stop of subscriptions) stop();
    session.protocol.unhandle('gitpulse');
  };
}
