import { z } from 'zod';
import { day } from './dates';

export const presets = [
  '个人工作日报',
  '技术开发日报',
  '面向领导的工作汇报',
  '团队工作日报',
  '个人工作周报',
  '团队工作周报',
  '月度工作总结',
];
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
  bots: z.string().default('*[[]bot]*\ndependabot*\nrenovate*\ngitlab-ci*\ngithub-actions*'),
  aliases: z
    .record(z.string(), z.object({ name: z.string(), team: z.string(), bot: z.boolean() }))
    .default({}),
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
  style: z.string().default(''),
  provider: z.string().default(''),
  promptProvider: z.string().default(''),
  fallback: z.string().default(''),
  budget: z.number().int().min(1).max(100).default(12),
  providers: z
    .array(
      z.object({
        id: z.string().uuid(),
        name: z.string(),
        kind: z.enum(['API', 'Codex', 'Cursor']),
        url: z.string(),
        model: z.string(),
        effort: z.string(),
        temperature: z.number().min(0).max(2),
        limit: z.number().int().min(64).max(128000),
        timeout: z.number().int().min(5).max(900),
      }),
    )
    .default([]),
  aiMode: z.enum(['基础', '标准', '深度']).default('标准'),
  aiIgnore: z.string().default(''),
  maxDiff: z.number().int().min(100).max(50000).default(6000),
  groupBy: z.enum(['项目', '分组', '业务']).default('项目'),
  onboard: z.boolean().default(false),
});
export type Config = z.infer<typeof configSchema>;
export type Provider = Config['providers'][number];
