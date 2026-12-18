import type { Row } from './project';
import { z } from 'zod';

export const filterSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    ids: z.array(z.string()),
    people: z.array(z.string()),
    team: z.string(),
    group: z.string(),
    tag: z.string(),
  })
  .refine(f => f.from <= f.to, '日期范围有误');
export type Filter = z.infer<typeof filterSchema>;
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
  status: string
  people: { email: string, author: string, name: string, team: string, bot: boolean }[]
  daily: Record<string, number>
  projects: Record<string, Metrics>
}
export function zero(): Metrics {
  return { count: 0, raw: 0, add: 0, del: 0, files: 0, touches: 0, active: 0 };
}
