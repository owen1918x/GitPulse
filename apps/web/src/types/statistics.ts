import type { Stats } from '@gitpulse/shared';
import { zero } from '@gitpulse/shared';

export type ViewStats = Stats & { total: number, dimensions: Record<string, Record<string, number>> };
export function empty(): ViewStats {
  return {
    rows: [],
    people: [],
    daily: {},
    metrics: zero(),
    projects: {},
    warnings: [],
    status: '不可用',
    total: 0,
    dimensions: {},
  };
}
