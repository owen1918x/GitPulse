import type { useStatistics } from './useStatistics';
import type { ViewStats } from '@/client';
import { iso, period } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { addDays, parseISO } from 'date-fns';
import { computed } from 'vue';
import { revision, useApp } from '@/client';
import { statisticsCache } from '@/views/dashboard/composables/statisticsCache';

export function useWeek({ enabled, today }: Pick<ReturnType<typeof useStatistics>, 'enabled' | 'today'>) {
  const { filter, post } = useApp();

  const weekFilter = computed(() => ({ ...filter, from: period('本周', today.value)[0], to: today.value }));
  // A single Mon–today query makes the weekday buckets unambiguous, even with pagination.
  const { data, isFetching } = useQuery({
    queryKey: computed(() => ['home-week', revision.value, weekFilter.value]),
    queryFn: () => post<ViewStats>('/stats', { filter: weekFilter.value, limit: 1 }),
    enabled,
    ...statisticsCache,
    retry: false,
  });
  return computed(() => {
    const available = data.value && data.value.status !== '不可用';
    const bins = data.value?.dimensions;
    const days = [...'一二三四五六日'].map((label, i) => {
      const date = iso(addDays(parseISO(weekFilter.value.from), i));
      return { date, label, count: bins?.星期分布?.[label] ?? 0, add: bins?.新增行数?.[date] ?? 0, del: bins?.删除行数?.[date] ?? 0 };
    });
    return { days, available: Boolean(available), loading: isFetching.value, status: data.value?.status, total: data.value?.metrics.count ?? 0 };
  });
}
export type Week = ReturnType<typeof useWeek>['value'];
