import { expect, it } from 'vitest';
import { stripMarkdownToPlain } from '../../apps/web/src/components/workspace/codemirror/frontmatter';

it('工作台摘要去掉成对的强调标记，保留标识符里的下划线和行内代码', () => {
  expect(stripMarkdownToPlain('# 修复 **登录** 与 *缓存*\n- 改 user_name 字段')).toBe('修复 登录 与 缓存 改 user_name 字段');
  expect(stripMarkdownToPlain('调整 `__init__` 和 `a*b*c`，见 [文档](docs/a.md)')).toBe('调整 __init__ 和 a*b*c，见 文档');
  expect(stripMarkdownToPlain('---\ntitle: 周报\n---\n_斜体_ ~~删除~~')).toBe('斜体 删除');
});
