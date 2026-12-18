import type { Store } from '@gitpulse/database';
import type { Report, SecretStore as Vault } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { message } from '@gitpulse/report-engine';
import { z } from 'zod';

function valid(url: string) {
  return /^https:\/\/hooks\.slack\.com\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(url);
}
const digest = (...values: string[]) => createHash('sha256').update(JSON.stringify(values)).digest('hex');
export function delivery(
  app: FastifyInstance,
  store: Store,
  vault: Vault,
  lookup: (id: string) => Report,
) {
  const reviews = new Map<string, { key: string, expires: number }>();
  app.post('/api/reports/slack', async (req) => {
    const { enabled, target, url } = z
      .object({ enabled: z.boolean(), target: z.string().trim().max(100), url: z.string().trim() })
      .parse(req.body);
    if (/https?:/i.test(target) || (enabled && (!target || !valid(url || (await vault.get('slack'))))))
      throw new Error('请提供频道名和有效的 Slack Incoming Webhook');
    if (enabled && url)
      await vault.set('slack', url);
    store.put('config', 'main', { ...store.config, slack: enabled, target });
    reviews.clear();
    return { ok: true };
  });
  async function ready(id: string) {
    const url = await vault.get('slack');
    const { target, slack } = store.config;
    const r = lookup(id);
    if (!slack || !target || !valid(url))
      throw new Error('请先配置 Slack');
    if (r.delivery === '结果待核实')
      throw new Error('上次发送中断，请先核对 Slack 频道，避免重复发送');
    if (['已发送', '发送中'].includes(r.delivery) || r.state === '已归档')
      throw new Error('此版本不可发送');
    const text = message(r);
    if (text.length > 39000)
      throw new Error('消息超出长度限制，请编辑后再发送');
    const hash = digest(text, url);
    if (store.get('sent', hash))
      throw new Error('相同内容已经发送或正在发送');
    const latest = store.reports
      .filter(other => other.series === r.series)
      .reduce((v, other) => Math.max(v, other.version), r.version);
    return { r, url, target, text, hash, key: digest(id, target, hash, r.state, String(latest)) };
  }
  app.post('/api/reports/review', async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.body);
    const { target, text, key, url } = await ready(id);
    const token = randomUUID();
    for (const [t, v] of reviews) {
      if (v.expires < Date.now())
        reviews.delete(t);
    }
    reviews.set(token, { key, expires: Date.now() + 300000 });
    return { target, text, token, fingerprint: digest(url).slice(0, 10) };
  });
  app.post('/api/reports/reconcile', async (req) => {
    const { id, received } = z.object({ id: z.uuid(), received: z.boolean() }).parse(req.body);
    store.transaction(() => {
      const report = lookup(id);
      if (report.delivery !== '结果待核实')
        throw new Error('当前版本无需核实，请刷新后查看');
      if (!received)
        store.releaseDelivery(id);
      store.put('report', id, { ...report, delivery: received ? '已发送' : '待审核' });
      store.log('Slack', `报告 ${id} · 人工核实${received ? '已收到' : '未收到，须重新审核'}`);
    });
    reviews.clear();
    return { ok: true };
  });
  app.post('/api/reports/send', async (req) => {
    const { id, token } = z.object({ id: z.uuid(), token: z.uuid() }).parse(req.body);
    const review = reviews.get(token);
    reviews.delete(token);
    if (!review || Date.now() > review.expires)
      throw new Error('请重新审核');
    const { r, url, target, text, key, hash } = await ready(id);
    if (
      review.key !== key
      || store.get('sent', hash)
      || ['已发送', '发送中'].includes(lookup(id).delivery)
    ) {
      throw new Error('内容、目标或状态已变更，请重新审核');
    }
    store.transaction(() => {
      store.put('sent', hash, id);
      store.put('sendingProcess', id, process.pid);
      store.put('report', id, { ...r, delivery: '发送中', target });
    });
    let ok = false;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mrkdwn: false, unfurl_links: false, unfurl_media: false }),
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
      ok = response.ok && (await response.text()).trim() === 'ok';
    }
    catch {
      ok = false;
    }
    const delivery = ok ? '已发送' : '发送失败';
    store.transaction(() => {
      if (!ok)
        store.remove('sent', hash);
      store.remove('sendingProcess', id);
      store.put('report', id, { ...lookup(id), delivery, target });
      store.log('Slack', `${r.title} V${r.version} · ${target} · ${delivery}`);
    });
    if (!ok)
      throw new Error('未收到发送确认，请检查频道后再手动审核重试');
    return { ok };
  });
}
