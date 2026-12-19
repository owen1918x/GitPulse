import { iso } from '@gitpulse/shared';
import { addDays, differenceInCalendarDays, endOfMonth, endOfQuarter, endOfWeek, parseISO, startOfMonth, startOfQuarter, startOfWeek } from 'date-fns';

export type Grain = '日' | '周' | '月' | '季度';

export function defaultGrain(days: number): Grain {
  if (days <= 31)
    return '日';
  if (days <= 120)
    return '周';
  return days <= 730 ? '月' : '季度';
}

export function buckets(start: string, stop: string, grain: Grain, values: Record<string, number>, partial: boolean) {
  const result: { key: string, end: string, label: string, value: number, dates: string[] }[] = [];
  if (!start || !stop || start > stop || !Object.keys(values).length)
    return result;
  const days = differenceInCalendarDays(parseISO(stop), parseISO(start)) + 1;
  // Keep very long sparse histories bounded, even if a user picks daily resolution.
  const sparse = partial || days > 3653;
  const sorted = sparse ? Object.keys(values).filter(d => d >= start && d <= stop).sort() : [];
  let key = sparse ? sorted[0] : start;
  let cursor = 0;
  while (key && key <= stop) {
    const date = parseISO(key);
    const first = grain === '季度' ? startOfQuarter(date) : grain === '月' ? startOfMonth(date) : grain === '周' ? startOfWeek(date, { weekStartsOn: 1 }) : date;
    const last = grain === '季度' ? endOfQuarter(date) : grain === '月' ? endOfMonth(date) : grain === '周' ? endOfWeek(date, { weekStartsOn: 1 }) : date;
    key = iso(first) < start ? start : iso(first);
    const end = iso(last) > stop ? stop : iso(last);
    const dates: string[] = [];
    if (sparse) {
      while (cursor < sorted.length && sorted[cursor] <= end) dates.push(sorted[cursor++]);
    }
    else {
      for (let current = date; iso(current) <= end; current = addDays(current, 1)) {
        dates.push(iso(current));
        if (iso(current) === end)
          break;
      }
    }
    const label = [
      key === end ? key : `${key} 至 ${end}`,
      key !== iso(first) || end !== iso(last) ? '按所选日期裁剪' : '',
      partial ? '覆盖不完整' : '',
    ].filter(Boolean).join(' · ');
    result.push({ key, end, label, dates, value: sumDates(dates, values) });
    if (end === stop)
      break;
    key = sparse ? sorted[cursor] : iso(addDays(last, 1));
  }
  return result;
}

export function sumDates(dates: string[], values?: Record<string, number>) {
  return dates.reduce((sum, d) => sum + (values?.[d] ?? 0), 0);
}
