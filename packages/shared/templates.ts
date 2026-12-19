import type { Config } from './config';

export const reportKinds = ['日报', '周报', '月报', '自定义'] as const;
export type ReportKind = (typeof reportKinds)[number];
/** Kinds that may name their own default; the rest use `Config.template`. */
export const defaultKinds = ['日报', '周报', '月报'] as const;
export type DefaultKind = (typeof defaultKinds)[number];
export const templateVariables = ['startDate', 'endDate', 'author', 'projects'] as const;
/** Report material is always attached after the template, so these would only duplicate it. */
export const retiredVariables = ['statistics', 'commits', 'diff'] as const;
const retiredPattern = new RegExp(`[ \\t]*\\{\\{(?:${retiredVariables.join('|')})\\}\\}`, 'g');

type TemplateChoice = Pick<Config, 'templates' | 'template' | 'kindTemplates'>;

/** The kind's own default, then the general default used for custom periods. */
export function templateFor(cfg: TemplateChoice, kind: string) {
  const name = (defaultKinds as readonly string[]).includes(kind) ? cfg.kindTemplates[kind as DefaultKind] : '';
  return name && cfg.templates.some(t => t.name === name) ? name : cfg.template;
}

export function chosenTemplate(cfg: TemplateChoice, kind: string, name?: string) {
  if (name === undefined)
    return templateFor(cfg, kind);
  if (!cfg.templates.some(t => t.name === name))
    throw new Error('报告模板不存在，请重新选择');
  return name;
}

export function retiredIn(text: string) {
  return retiredVariables.filter(name => text.includes(`{{${name}}}`));
}

export function dropRetired(text: string) {
  return text.replace(retiredPattern, '');
}

export function reportRules(groupBy: Config['groupBy']) {
  return `按${groupBy}组织。用简洁中文归纳功能、修复、优化和重构，合并重复工作。每条附原始引用编号，仅基于材料，不臆测结果，不回显代码、密钥或重算数字。`;
}
