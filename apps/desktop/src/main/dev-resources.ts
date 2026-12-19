import process from 'node:process';

// Preserve the renderer origin, IPC checks and sandbox even with Vite HMR.
export async function resource(url: URL, policy: string) {
  const port = Number(process.env.GITPULSE_DEV_PORT);
  const token = process.env.GITPULSE_DEV_TOKEN;
  if (!token || !Number.isInteger(port) || port < 1 || port > 65535)
    return new Response(null, { status: 403 });
  const host = `127.0.0.1:${port}`;
  const response = await fetch(`http://${host}${url.pathname}${url.search}`, {
    headers: { 'x-gitpulse-dev': token, 'accept': url.pathname === '/' ? 'text/html' : '*/*' },
    redirect: 'error',
  });
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    headers: {
      'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
      'Content-Security-Policy': policy.replace('connect-src \'self\'', `connect-src 'self' ws://${host}`),
      'Cache-Control': 'no-store',
    },
  });
}
