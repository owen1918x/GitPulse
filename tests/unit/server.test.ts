import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { expect, it } from 'vitest';
import { buildApplication } from '../../apps/server/src/app';

it('mounts isolated modules behind common origin validation, schema and response policies', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-routes-'));
  const store = new Store(dir);
  const { app } = await buildApplication(store, 47839, join(dir, 'web'));
  const headers = { 'host': '127.0.0.1:47839', 'x-gitpulse': '1' };
  try {
    const api = await app.inject({ method: 'GET', url: '/api/openapi', headers });
    expect(api.statusCode).toBe(200);
    const paths = api.json().paths;
    const filter = { from: '2026-12-17', to: '2026-12-15', people: [], ids: [], tag: '', group: '', team: '' };
    for (const url of ['/api/stats', '/api/ai/preview', '/api/reports/generate']) {
      expect(paths[url].post).toBeDefined();
      const result = await app.inject({ method: 'POST', url, headers, payload: { filter, mode: '数据', kind: '自定义' } });
      expect(result.statusCode).toBe(400);
      expect(result.json().message).toContain('日期范围有误');
    }
    const url = '/api/state';
    expect((await app.inject({ method: 'POST', url, headers: { ...headers, origin: 'https://example.invalid' } })).statusCode).toBe(403);
    store.put('report', 'sample', { id: 'sample', details: [1], projectStats: [1], title: 'sample' });
    const response = await app.inject({ method: 'POST', url, headers });
    expect(response.json().reports).toEqual([{ id: 'sample', title: 'sample' }]);
    const stale = { ...store.config, slack: true, target: '#old', me: 'new name' };
    const saved = await app.inject({ method: 'POST', url: '/api/config', headers, payload: stale });
    expect(saved.statusCode).toBe(200);
    expect(store.config).toMatchObject({ slack: false, target: '', me: 'new name' });
  }
  finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
