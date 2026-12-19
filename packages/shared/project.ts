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
  color: z.string().default('#0a9a79'),
  description: z.string().default(''),
  ignore: z.string().default(''),
  link: z.string().default(''),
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
