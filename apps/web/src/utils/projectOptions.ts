import type { Project } from '@gitpulse/shared';

export function projectOptionsFor(projects: Project[], placeholder = '全部项目') {
  const names = new Map<string, number>();
  for (const p of projects)
    names.set(p.name, (names.get(p.name) ?? 0) + 1);
  return [
    { label: placeholder, value: '' },
    ...projects.map(p => ({
      label: p.name,
      value: p.id,
      description: names.get(p.name) === 1 ? undefined : p.path,
    })),
  ];
}
