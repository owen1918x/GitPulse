import { filterSchema } from '@gitpulse/shared';
import { z } from 'zod';

export const statisticsSchema = z.object({
  filter: filterSchema,
  excluded: z.boolean().optional(),
  sort: z.enum(['add', 'del', 'total']).optional(),
  summary: z.boolean().default(false),
  sameProgress: z.boolean().default(false),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(5000).default(500),
  dimension: z.string().default(''),
  key: z.string().default(''),
  search: z.string().default(''),
});
export type StatisticsQuery = z.infer<typeof statisticsSchema>;
