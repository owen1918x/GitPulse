import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { chosenTemplate, configSchema, dropRetired, presets, retiredIn, templateFor } from '@gitpulse/shared';
import { expect, it } from 'vitest';

const templates = ['通用', '日报写法', '周报写法'].map(name => ({ name, text: name, history: [] }));

it('picks the kind default and falls back to the general default', () => {
  const cfg = configSchema.parse({ templates, template: '通用', kindTemplates: { 日报: '日报写法', 周报: '已删除' } });
  expect(templateFor(cfg, '日报')).toBe('日报写法');
  expect(templateFor(cfg, '周报')).toBe('通用');
  expect(templateFor(cfg, '月报')).toBe('通用');
  expect(templateFor(cfg, '自定义')).toBe('通用');
});

it('gives fresh installs per-kind presets but keeps earlier configs on their single default', () => {
  const store = new Store(mkdtempSync(join(tmpdir(), 'gp-templates-')));
  try {
    expect(templateFor(store.config, '周报')).toBe('个人工作周报');
    expect(templateFor(store.config, '月报')).toBe('月度工作总结');
    expect(Object.values(store.config.kindTemplates).every(name => presets.includes(name))).toBe(true);
    const { kindTemplates: _, ...legacy } = { ...store.config, template: '技术开发日报' };
    store.put('config', 'main', legacy);
    expect(store.config.kindTemplates).toEqual({});
    expect(templateFor(store.config, '周报')).toBe('技术开发日报');
  }
  finally {
    store.db.close();
    rmSync(store.dir, { recursive: true, force: true });
  }
});

it('lists retired variables that would only duplicate the attached material', () => {
  expect(retiredIn('{{author}} {{commits}} {{diff}}')).toEqual(['commits', 'diff']);
  expect(retiredIn('{{startDate}} {{projects}}')).toEqual([]);
});

it('drops retired variables without touching the surrounding layout', () => {
  expect(dropRetired('- 项目 {{commits}}\n  - 子项  对齐\n{{diff}}')).toBe('- 项目\n  - 子项  对齐\n');
});

it('rejects an explicitly chosen template that no longer exists', () => {
  const cfg = configSchema.parse({ templates, template: '通用', kindTemplates: { 周报: '周报写法' } });
  expect(chosenTemplate(cfg, '周报')).toBe('周报写法');
  expect(chosenTemplate(cfg, '周报', '日报写法')).toBe('日报写法');
  expect(() => chosenTemplate(cfg, '日报', '已删除')).toThrow('报告模板不存在');
});
