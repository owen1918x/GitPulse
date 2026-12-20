import type { Store } from '@gitpulse/database';
import type { SecretStore, WorkFact, WorkInput } from '@gitpulse/shared';
import { createHmac, randomBytes } from 'node:crypto';
import { clean, endpoint, provider, Session } from '@gitpulse/ai-provider';
import { parseWorkAnswer, proposals, workPrompt } from '@gitpulse/ai-provider/work';
import { applyWorkProposals } from '@gitpulse/database/work-items';
import { stats } from '@gitpulse/git-engine';
import { readBoard } from '@gitpulse/report-engine/workday';
import { filterSchema, workCommitKey } from '@gitpulse/shared';
import { z } from 'zod';

const context = z.object({ filter: filterSchema, version: z.string().length(64) });
const token = z.string().length(64);
const choices = z.array(z.number().int().nonnegative()).min(1).max(50).refine(ids => new Set(ids).size === ids.length);
const request = context.extend({ token, selected: choices });
const apply = context.extend({ token, proposals, selected: choices });
const changed = '来源、身份、授权或服务已变化，请重新预览';

export function createWorkAssistant(store: Store, vault: SecretStore) {
  const salt = randomBytes(32);
  const sign = (value: unknown) => createHmac('sha256', salt).update(JSON.stringify(value)).digest('hex');

  function prepare(input: z.infer<typeof context>) {
    const { data, view, rows } = readBoard(store, input.filter, stats);
    if (!view.editable || input.version !== view.version)
      throw new Error(changed);
    const service = provider(store, store.config.provider);
    const dest = service.kind === 'API' ? endpoint(service) : service.kind;
    const target = [service.name, dest, service.model || '默认模型'].join(' · ');
    const allowed = new Map(store.projects.filter(p => p.enabled && p.ai).map(p => [p.id, p]));
    const origins = new Map(rows.map(r => [workCommitKey(r), r.source || r.pid]));
    const inputs: WorkInput[] = [];
    const localTitles: string[] = [];
    const facts = new Map<number, WorkFact>();
    for (const item of view.items) {
      const [fact] = item.facts;
      const project = allowed.get(fact.pid);
      if (!project || project.link || fact.date !== input.filter.from || item.facts.length !== 1 || item.id !== fact.key)
        continue;
      if (fact.hash && !allowed.has(origins.get(fact.key) ?? ''))
        continue;
      const index = inputs.length + 1;
      const text = clean(fact.text).slice(0, fact.hash ? 1000 : 4000);
      inputs.push({ index, project: clean(project.name), kind: fact.hash ? '提交' : '记录', text });
      localTitles.push(clean(item.title));
      facts.set(index, fact);
    }
    const signature = sign([view.version, service, inputs, [...origins]]);
    return { data, service, facts, preview: { target, inputs, localTitles, token: signature } };
  }

  const previewWork = (body: unknown) => prepare(context.parse(body)).preview;
  async function run(body: unknown) {
    const input = request.parse(body);
    const { preview, service, facts, data } = prepare(input);
    const chosen = preview.inputs.filter(i => input.selected.includes(i.index));
    if (input.token !== preview.token || chosen.length !== input.selected.length)
      throw new Error(changed);
    const prompt = workPrompt(chosen);
    if (prompt.length > 24000)
      throw new Error('本次内容过长，请减少选择后重试');
    const authorize = () => {
      if (prepare(input).preview.token !== input.token)
        throw new Error(changed);
    };
    const session = new Session(store, vault, undefined, authorize, { purpose: '事项整理' });
    const answer = await session.call(service, prompt);
    authorize();
    const selected = new Map(chosen.map(i => [i.index, facts.get(i.index)!]));
    const result = parseWorkAnswer(answer, selected, data.feedback);
    return { proposals: result, token: sign([preview.token, result]) };
  }
  function accept(body: unknown) {
    const input = apply.parse(body);
    const { preview, data, facts } = prepare(input);
    if (sign([preview.token, input.proposals]) !== input.token)
      throw new Error(changed);
    const changes = input.selected.map((index) => {
      const proposal = input.proposals[index];
      if (!proposal)
        throw new Error('请选择有效的建议');
      return { title: proposal.title, facts: proposal.sources.map(key => facts.get(key)!) };
    });
    store.transaction(() => applyWorkProposals(store, data, changes));
    return { ok: true };
  }
  return { previewWork, run, accept };
}
