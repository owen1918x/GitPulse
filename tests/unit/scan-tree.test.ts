import { projectSchema } from '@gitpulse/shared';
import { expect, it } from 'vitest';
import { under } from '../../apps/web/src/views/projects/paths';
import { buildScanTree } from '../../apps/web/src/views/projects/scanTree';

function repo(name: string) {
  return projectSchema.parse({
    id: name,
    name,
    path: `C:/Code/tools/${name}`,
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: [],
  });
}

it('matches directory boundaries on Windows and preserves POSIX case', () => {
  expect(under('C:/Code/tools/alpha', 'c:\\code\\')).toBe(true);
  expect(under('C:/Code-old', 'c:/code')).toBe(false);
  expect(under('//NAS/work/repo', '//nas/WORK')).toBe(true);
  expect(under('/opt/Tools/a', '/opt/tools')).toBe(false);
});

it('groups overlapping roots once and limits selection to matching projects', () => {
  const roots = ['C:/Code/tools', 'C:/Code'];
  const projects = [repo('alpha'), repo('beta')];
  const filtered = buildScanTree(roots, projects, ' ALPHA ', new Set());
  expect(filtered.map(n => n.name)).toEqual(['C:/Code', 'tools', 'alpha']);
  expect(filtered[0].children).toEqual([projects[0]]);
  const collapsed = buildScanTree(roots, projects, '', new Set(['C:/Code/tools']));
  expect(collapsed.map(n => n.name)).toEqual(['C:/Code', 'tools']);
  expect(collapsed[1].children).toEqual(projects);
});
