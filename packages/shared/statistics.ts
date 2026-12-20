import type { Config } from './config';
import type { Row } from './project';
import { z } from 'zod';

export const filterSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    ids: z.array(z.string()),
    people: z.array(z.string()),
    includeNotes: z.boolean().optional(),
    team: z.string(),
    group: z.string(),
    tag: z.string(),
  })
  .refine(f => f.from <= f.to, '日期范围有误');
export type Filter = z.infer<typeof filterSchema>;
export function reportScope(f: Filter) {
  return JSON.stringify([[...f.ids].sort(), [...f.people].sort(), f.team, f.group, f.tag, f.includeNotes]);
}
export const dailyTextLimit = 100000;
export const dailyAppendSchema = z.object({
  id: z.uuid(),
  token: z.string().length(64),
  text: z.string().trim().min(1).max(dailyTextLimit),
});
export type DailyAppend = z.infer<typeof dailyAppendSchema>;
export interface DailyChanges {
  repeated?: string[]
  status: 'unchanged' | 'review' | 'append' | 'unsupported'
  commits: number
  notes: number
  text: string
  token: string
  message: string
}

export function includeWorkNotes(f: Filter, c: Config, noProjects: boolean) {
  if (f.includeNotes !== undefined)
    return f.includeNotes;
  if (f.team)
    return false;
  if (!f.people.length)
    return noProjects && !c.me;
  // Legacy display names can match multiple people once an identity is resolved.
  const mine = c.meId ? `id:${c.meId}` : c.me;
  return f.people.length === 1 && !!mine && mine === f.people[0];
}
export interface Metrics {
  count: number
  raw: number
  add: number
  del: number
  files: number
  touches: number
  active: number
}
export interface Stats {
  metrics: Metrics
  rows: Row[]
  warnings: string[]
  coverageIssues?: { projectId: string, projectName: string, kind: 'source' | 'range', reason: string }[]
  status: string
  people: { email: string, author: string, name: string, team: string, bot: boolean }[]
  dailyMetrics?: Record<string, { count: number, add: number, del: number, active: number }>
  daily: Record<string, number>
  projects: Record<string, Metrics>
}
export function zero(): Metrics {
  return { count: 0, raw: 0, add: 0, del: 0, files: 0, touches: 0, active: 0 };
}
