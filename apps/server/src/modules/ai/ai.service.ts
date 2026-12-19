import type { Store } from '@gitpulse/database';
import type { CallPurpose, SecretStore as Vault } from '@gitpulse/shared';
import { createHmac, randomBytes } from 'node:crypto';
import { instruction, prepare, promptSections, provider, Session } from '@gitpulse/ai-provider';
import { stats } from '@gitpulse/git-engine';
import { confirmedDays, selectNotes } from '@gitpulse/report-engine';
import { chosenTemplate, filterSchema as filter, providerDraft, reportKinds, templateVariables } from '@gitpulse/shared';
import { z } from 'zod';

const id = z.object({ id: z.uuid() });
export function createAssistant(store: Store, vault: Vault) {
  const salt = randomBytes(32);
  const writing = z.object({
    style: z.string().max(20000).optional(),
    groupBy: z.enum(['项目', '分组', '业务']).optional(),
  });
  /** Trials follow the unsaved writing settings shown beside the editor. */
  function drafted(input: z.infer<typeof writing>) {
    const c = store.config;
    return { ...c, style: input.style ?? c.style, groupBy: input.groupBy ?? c.groupBy };
  }
  const trialSchema = writing.extend({
    date: z.iso.date(),
    project: z.string().min(1),
    draft: z.string().trim().min(1).max(30000),
  });
  async function trial(input: unknown) {
    const { date, project, draft, ...settings } = trialSchema.parse(input);
    const cfg = drafted(settings);
    const service = provider(store, cfg.promptProvider || cfg.provider);
    const selected = store.projects.find(p => p.id === project && p.enabled && p.ai && !p.link);
    if (!selected)
      throw new Error('请在 AI 管理的“数据与隐私”中为主项目开启 AI 授权');
    const f = { from: date, to: date, ids: [project], includeNotes: true, people: [], team: '', group: '', tag: '' };
    const parts = await prepare(cfg, store.projects, stats(store, f), selectNotes(store, f));
    if (!parts.length)
      throw new Error('当天没有可用的已授权提交或工作记录，请更换日期');
    const text = instruction(
      { ...cfg, templates: [{ name: cfg.template, text: draft, history: [] }] },
      f,
      [parts[0]],
    );
    const token = createHmac('sha256', salt)
      .update(JSON.stringify([date, project, text, service]))
      .digest('hex');
    return {
      text,
      token,
      batches: parts.length,
      service: service.id,
      target: [service.name, service.url || service.kind, service.model || '默认模型'].join(' · '),
    };
  }
  async function preview(body: unknown) {
    const { filter: f, kind, template } = z
      .object({
        filter,
        kind: z.enum(reportKinds).default('自定义'),
        template: z.string().optional(),
      })
      .parse(body);
    const s = stats(store, f);
    const cfg = { ...store.config, template: chosenTemplate(store.config, kind, template) };
    const covered = confirmedDays(store, f, kind, s);
    const parts = await prepare(
      cfg,
      store.projects,
      { ...s, rows: s.rows.filter(r => !covered.has(r.date)) },
      selectNotes(store, f).filter(n => !covered.has(n.date)),
    );
    return {
      text:
        parts.map(batch => instruction(cfg, f, [batch])).join('\n\n────────\n\n')
        || (covered.size
          ? '已确认日报覆盖的日期仅在本地汇总，剩余日期无可发送数据。'
          : '没有可发送的数据。只发送已授权项目及关联的工作记录。'),
      sections: parts.length
        ? { ...promptSections(cfg, f, parts), material: parts.map(batch => JSON.stringify(batch, null, 2)) }
        : undefined,
    };
  }
  const calls = new Map<string, { token: AbortController, value: string }>();
  async function run(body: unknown) {
    const {
      id: key,
      task,
      text,
      example,
      ...settings
    } = id
      .extend({
        task: z.enum(['试用', '优化', '风格', '连接', '真实数据']),
        text: z.string().max(30000),
        example: z.string().default(''),
      })
      .extend(writing.shape)
      .parse(body);
    const c = drafted(settings);
    let prompt = '回答 OK';
    if (task === '试用') {
      const f = { from: '2026-01-01', to: '2026-01-01' };
      const data = [
        {
          project: '示例商城',
          group: '零售',
          context: '示例数据',
          items: [
            {
              date: f.from,
              author: '示例成员',
              text: '修复商品搜索结果分页',
              ref: 'abcd1234',
              add: 12,
              del: 6,
            },
          ],
        },
      ];
      prompt = instruction({ ...c, templates: [{ name: c.template, text, history: [] }] }, f, data);
    }
    if (task === '优化') {
      prompt
        = `根据要求改写或创建工作报告的写作要求，仅输出可编辑的模板正文。可用变量 ${templateVariables.map(v => `{{${v}}}`).join(' ')}。提交、统计和写作规则会自动附在模板之后，不要在模板中要求或复述它们。\n${
          text}`;
    }
    if (task === '风格') {
      const report = store.reports.find(r => r.id === example);
      if (!report)
        throw new Error('请选择报告');
      prompt
        = `仅提炼语气、结构、句式和篇幅偏好，禁止复述事实、专名或隐私。参考文本：\n${
          report.body.slice(0, 12000)}`;
    }
    const purposes: Record<typeof task, CallPurpose> = {
      试用: '示例试运行',
      优化: '模板调整',
      风格: '风格提炼',
      连接: '连接测试',
      真实数据: '真实数据试运行',
    };
    const record = { purpose: purposes[task] };
    const job = { token: new AbortController(), value: '' };
    if (calls.has(key))
      throw new Error('任务重复');
    calls.set(key, job);
    try {
      if (task === '真实数据') {
        const confirmed = trialSchema.extend({ token: z.string().length(64) }).parse(body);
        const authorized = JSON.stringify([store.config, store.projects]);
        const preview = await trial(confirmed);
        if (preview.token !== confirmed.token)
          throw new Error('试运行输入或目标已改变，请重新预览');
        const validate = () => {
          if (authorized !== JSON.stringify([store.config, store.projects]))
            throw new Error('配置已改变，请重新预览');
        };
        return {
          text: await new Session(store, vault, job.token.signal, validate, record).call(
            preview.service,
            preview.text,
            t => (job.value += t),
          ),
        };
      }
      if (task === '连接') {
        const draft = providerDraft(body);
        return {
          text: await new Session(store, vault, job.token.signal, undefined, record).call(
            draft.provider,
            prompt,
            t => (job.value += t),
            draft.secret,
          ),
        };
      }
      return {
        text: await new Session(store, vault, job.token.signal, undefined, record).call(
          c.promptProvider || c.provider,
          prompt,
          t => (job.value += t),
        ),
      };
    }
    finally {
      calls.delete(key);
    }
  }
  return { trial, preview, run, calls };
}
