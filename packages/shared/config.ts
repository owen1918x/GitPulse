import { z } from 'zod';
import { day } from './dates';
import { defaultKinds } from './templates';

export const presets = [
  '个人工作日报',
  '技术开发日报',
  '面向领导的工作汇报',
  '团队工作日报',
  '个人工作周报',
  '团队工作周报',
  '月度工作总结',
];
export const ruleSchema = z.object({
  name: z.string().trim().min(1).max(80),
  enabled: z.boolean(),
  field: z.enum(['提交信息', '作者', '邮箱']),
  match: z.enum(['包含', '开头', '结尾', '完全匹配', '正则']),
  pattern: z.string().trim().min(1).max(256),
  projects: z.array(z.string()),
});
export type CommitRule = z.infer<typeof ruleSchema>;
export const providerSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  kind: z.enum(['API', 'Codex', 'Cursor']),
  url: z.string(),
  model: z.string(),
  effort: z.string(),
  temperature: z.number().min(0).max(2),
  limit: z.number().int().min(64).max(128000),
  timeout: z.number().int().min(5).max(900),
});
/** An unsaved service checked from the form; `secret` is used only for this request. */
export function providerDraft(input: unknown) {
  const draft = z.object({ provider: providerSchema, secret: z.string().max(2048).default('') }).parse(input);
  if (draft.provider.kind === 'Cursor')
    throw new Error('Cursor 当前不可调用');
  return { provider: draft.provider, secret: draft.secret.trim() };
}
export const configSchema = z.object({
  zone: z
    .string()
    .refine((v) => {
      try {
        day(Date.now(), v);
        return true;
      }
      catch {
        return false;
      }
    })
    .default(Intl.DateTimeFormat().resolvedOptions().timeZone),
  roots: z.array(z.string()).default([]),
  excluded: z.array(z.string()).default([]),
  since: z.string().default('365'),
  ignore: z
    .string()
    .default(
      'package-lock.json\npnpm-lock.yaml\nyarn.lock\nnode_modules/**\ndist/**\nbuild/**\n*.min.js\n*.min.css',
    ),
  merges: z.boolean().default(false),
  smart: z.boolean().default(false),
  keep: z.array(z.string()).default([]),
  /** Project pairs the user confirmed as independent despite looking like copies; see `pairKey`. */
  separate: z.array(z.string()).default([]),
  bots: z.string().default('*[[]bot]*\ndependabot*\nrenovate*\ngitlab-ci*\ngithub-actions*'),
  aliases: z
    .record(z.string(), z.object({ id: z.string().optional(), name: z.string(), team: z.string(), bot: z.boolean() }))
    .default({}),
  meId: z.string().default(''),
  reviewPeople: z.boolean().default(false),
  following: z.array(z.string()).default([]),
  ignored: z.array(z.string()).default([]),
  collections: z.array(z.object({ id: z.string(), name: z.string(), members: z.array(z.string()) })).default([]),
  defaultScope: z.string().default('me'),
  plans: z.array(z.object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(100),
    time: z.iso.time({ precision: -1 }),
    enabled: z.boolean(),
    weekdays: z.boolean(),
    template: z.string(),
    ai: z.boolean(),
    people: z.array(z.string()),
    ids: z.array(z.string()),
    team: z.string(),
    group: z.string(),
    tag: z.string(),
    authorization: z.uuid().optional(),
    issue: z.string().default(''),
  })).max(50).default([]),
  changes: z.array(z.string()).default([]),
  rules: z.array(ruleSchema).max(100).default([]),
  includeBots: z.boolean().default(false),
  overrides: z.record(z.string(), z.object({ merges: z.boolean().optional(), smart: z.boolean().optional(), includeBots: z.boolean().optional() })).default({}),
  me: z.string().default(''),
  syncLimit: z.number().int().min(1).max(10).default(3),
  aiLimit: z.number().int().min(1).max(5).default(1),
  slack: z.boolean().default(false),
  target: z.string().default(''),
  auto: z.boolean().default(false),
  time: z.iso.time({ precision: -1 }).default('18:30'),
  syncEvery: z.number().int().min(0).default(0),
  empty: z.enum(['跳过', '草稿', '工作记录']).default('跳过'),
  autoAI: z.boolean().default(false),
  autoBackup: z.boolean().default(false),
  retain: z.number().int().min(1).max(100).default(7),
  templates: z
    .array(z.object({ name: z.string(), text: z.string(), history: z.array(z.string()) }))
    .default(
      presets.map((name, i) => ({
        name,
        text:
          `请撰写${
            name
          }。${
            [
              '简要概述个人当天完成的事项',
              '突出实现细节和技术影响',
              '面向管理者，突出业务结果，减少术语',
              '按团队成员和项目组织',
              '归纳本周个人产出',
              '按项目整理全队本周进展',
              '按主题总结本月进展',
            ][i]
          }。周期 {{startDate}} 至 {{endDate}}，作者 {{author}}，项目 {{projects}}。`,
        history: [],
      })),
    ),
  template: z.string().default(presets[0]),
  /** Unset kinds fall back to `template`. */
  kindTemplates: z.partialRecord(z.enum(defaultKinds), z.string()).default({
    日报: '个人工作日报',
    周报: '个人工作周报',
    月报: '月度工作总结',
  }),
  style: z.string().default(''),
  provider: z.string().default(''),
  promptProvider: z.string().default(''),
  fallback: z.string().default(''),
  budget: z.number().int().min(1).max(100).default(12),
  providers: z.array(providerSchema).default([]),
  aiMode: z.enum(['基础', '标准', '深度']).default('标准'),
  aiIgnore: z.string().default(''),
  maxDiff: z.number().int().min(100).max(50000).default(6000),
  groupBy: z.enum(['项目', '分组', '业务']).default('项目'),
  onboard: z.boolean().default(false),
});
export type Config = z.infer<typeof configSchema>;
/** Configs saved before per-kind defaults keep their single default template; only fresh installs get presets. */
export function parseSavedConfig(saved: unknown) {
  return configSchema.parse(saved && typeof saved === 'object' ? { kindTemplates: {}, ...saved } : {});
}
export type Provider = Config['providers'][number];
