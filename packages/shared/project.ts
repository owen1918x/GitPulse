import { z } from 'zod';

export const projectSchema = z.object({
  id: z.string(),
  path: z.string(),
  name: z.string(),
  branch: z.string(),
  latest: z.string(),
  remote: z.string(),
  common: z.string(),
  refs: z.array(z.string()),
  selected: z.array(z.string()).default([]),
  removed: z.boolean().optional(),
  pinned: z.number().optional(),
  enabled: z.boolean().default(true),
  sync: z.boolean().default(true),
  ai: z.boolean().default(false),
  deep: z.boolean().default(false),
  group: z.string().default(''),
  tags: z.string().default(''),
  issueSpace: z.string().trim().max(80).optional(),
  color: z.string().default('#0a9a79'),
  description: z.string().default(''),
  ignore: z.string().default(''),
  link: z.string().default(''),
  /** Project this one was derived from; commits both share count only there (ADR 0007). */
  upstream: z.string().default(''),
  last: z.number().default(0),
  error: z.string().default(''),
  start: z.number().default(0),
  signature: z.string().default(''),
});
export type Project = z.infer<typeof projectSchema>;
export interface Change { path: string, add: number, del: number, binary: boolean }
export interface Commit {
  hash: string
  email: string
  author: string
  ts: number
  subject: string
  merge: boolean
  files: Change[]
  patch: string
}
export type Row = Commit & {
  pid: string
  source: string
  person: string
  team: string
  matchedRules?: number[]
  reason: string
  date: string
  add: number
  del: number
  duplicate: string
};
export function names(p: Project) {
  return p.link || p.id;
}

/** Whether making `upstream` the upstream of `id` would lead back to `id`; copies resolve to their main project. */
export function upstreamCycle(projects: readonly Pick<Project, 'id' | 'link' | 'upstream'>[], id: string, upstream: string) {
  const byId = new Map(projects.map(p => [p.id, p]));
  const main = (ref?: string) => {
    const p = ref ? byId.get(ref) : undefined;
    return p?.link ? byId.get(p.link) : p;
  };
  const self = main(id)?.id ?? id;
  const seen = new Set<string>();
  for (let p = main(upstream); p && !seen.has(p.id); p = main(p.upstream)) {
    if (p.id === self)
      return true;
    seen.add(p.id);
  }
  return false;
}

/**
 * The upstream to store for `project`. A changed upstream must be valid; an unchanged one that has
 * since become stale (removed, now a copy, now cyclic) is repaired or dropped so other edits still save.
 */
export function resolveUpstream(projects: readonly Project[], project: Project, previous = '') {
  const { upstream } = project;
  if (!upstream || project.link)
    return '';
  const target = projects.find(p => p.id === upstream);
  const base = target?.link ? projects.find(p => p.id === target.link) : target;
  const valid = !!base && base.id !== project.id && !upstreamCycle(projects, project.id, base.id);
  if (upstream !== previous) {
    if (!target || target.id === project.id || target.link)
      throw new Error('上游项目不存在或是其他项目的副本');
    if (!valid)
      throw new Error('上游关系不能成环');
    return upstream;
  }
  return valid ? base!.id : '';
}
