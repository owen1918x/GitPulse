import type { Store } from '@gitpulse/database';
import type { SecretStore as Vault } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { agents, endpoint, headers, provider } from '@gitpulse/ai-provider';
import { providerDraft } from '@gitpulse/shared';
import { z } from 'zod';
import { createAssistant } from './ai.service';
import { registerWorkAI } from './work.route';

const id = z.object({ id: z.uuid() });
export function registerAI(app: FastifyInstance, store: Store, vault: Vault) {
  registerWorkAI(app, store, vault);
  const { trial, preview, run, calls } = createAssistant(store, vault);
  app.post('/api/ai/trial', req => trial(req.body));
  app.post('/api/ai/detect', async () => ({ agents: await agents() }));
  app.post('/api/ai/preview', req => preview(req.body));
  app.post('/api/ai/run', req => run(req.body));
  app.post('/api/ai/secret', async (req) => {
    const { id: key, secret } = id.extend({ secret: z.string().max(2048) }).parse(req.body);
    const p = provider(store, key);
    if (p.kind !== 'API')
      throw new Error('本机 Agent 复用登录状态');
    const dest = secret ? endpoint(p) : '';
    await vault.set(key, secret);
    store.put('keySite', key, dest);
    return { ok: true };
  });
  app.post('/api/ai/models', async (req) => {
    const { provider: p, secret } = providerDraft(req.body);
    if (p.kind !== 'API')
      throw new Error('Agent 请手动输入模型名称');
    const url = endpoint(p);
    const res = await fetch(`${url}/models`, {
      headers: await headers(store, vault, p, secret),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    }).catch(() => {
      throw new Error('模型列表请求失败');
    });
    if (!res.ok)
      throw new Error(`模型列表接口状态 ${res.status}`);
    return z
      .object({ data: z.array(z.object({ id: z.string() })) })
      .parse(await res.json())
      .data
      .map(m => m.id);
  });
  app.post('/api/ai/status', async (req) => {
    const { id: key, stop } = id.extend({ stop: z.boolean() }).parse(req.body);
    const job = calls.get(key);
    if (stop)
      job?.token.abort();
    return { text: job?.value || '' };
  });
}
