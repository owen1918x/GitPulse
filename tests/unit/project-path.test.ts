import { expect, it } from 'vitest';
import { basename, dirname, resolveProjectPath } from '../../apps/web/src/utils/projectPath';

it('项目文件链接按所在文件目录解析，去掉锚点与查询并解码', () => {
  expect(resolveProjectPath('docs/guide/a.md', './b.md#intro')).toBe('docs/guide/b.md');
  expect(resolveProjectPath('docs/guide/a.md', '../img/my%20logo.png?v=2')).toBe('docs/img/my logo.png');
  expect(resolveProjectPath('docs/a.md', '/README.md')).toBe('README.md');
  expect(resolveProjectPath('README.md', 'src/index.ts')).toBe('src/index.ts');
  expect(resolveProjectPath(undefined, 'a/./b/../c.md')).toBe('a/c.md');
  expect(resolveProjectPath('docs/a.md', '100%.md')).toBe('docs/100%.md');
  expect(resolveProjectPath('docs/a.md', 'my%20file%.md')).toBe('docs/my file%.md');
  expect(resolveProjectPath('docs/a.md', 'img\\logo.png')).toBe('docs/img/logo.png');
});

it('项目文件链接拒绝越过根目录、网络路径、其他协议与纯锚点', () => {
  expect(resolveProjectPath('a.md', '../secret.txt')).toBeNull();
  expect(resolveProjectPath('docs/a.md', '../../x')).toBeNull();
  expect(resolveProjectPath('a.md', '//evil.example/x.png')).toBeNull();
  expect(resolveProjectPath('a.md', '\\\\server\\share')).toBeNull();
  expect(resolveProjectPath('a.md', 'mailto:me@example.com')).toBeNull();
  expect(resolveProjectPath('a.md', 'C:/Windows/win.ini')).toBeNull();
  expect(resolveProjectPath('a.md', '#top')).toBeNull();
  expect(resolveProjectPath('a.md', '%2e%2e/x')).toBeNull();
  expect(resolveProjectPath('a.md', 'C%3A/Windows/win.ini')).toBeNull();
  expect(resolveProjectPath('a.md', '%5C..%5C..%5Cx')).toBeNull();
  expect(resolveProjectPath('docs/a.md', 'a\\..\\..\\..\\x')).toBeNull();
  expect(resolveProjectPath('a.md', '%2F%2Fevil.example/x')).toBeNull();
  expect(resolveProjectPath('a.md', 'x%00.md')).toBeNull();
});

it('文件名与目录按正斜杠切分', () => {
  expect(basename('src/a/b.ts')).toBe('b.ts');
  expect(basename('b.ts')).toBe('b.ts');
  expect(dirname('src/a/b.ts')).toBe('src/a');
  expect(dirname('b.ts')).toBe('');
});
