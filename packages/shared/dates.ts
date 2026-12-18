import {
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
  subMonths,
} from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export const day = (d: Date | number, zone: string) => formatInTimeZone(d, zone, 'yyyy-MM-dd');
export const iso = (d: Date) => format(d, 'yyyy-MM-dd');
export function period(key: string, base: string) {
  const now = parseISO(base);
  const mon = startOfWeek(now, { weekStartsOn: 1 });
  const month = startOfMonth(now);
  const ranges: Record<string, Date[]> = {
    今日: [now, now],
    昨日: [subDays(now, 1), subDays(now, 1)],
    本周: [mon, now],
    上周: [subDays(mon, 7), subDays(mon, 1)],
    本月: [month, now],
    上月: [subMonths(month, 1), subDays(month, 1)],
    今年: [startOfYear(now), now],
    近七天: [subDays(now, 6), now],
  };
  return (ranges[key] || ranges.今日).map(iso);
}
export function bounds(from: string, to: string, zone: string) {
  return [
    fromZonedTime(`${from}T00:00:00`, zone).getTime() / 1000,
    fromZonedTime(`${iso(subDays(parseISO(to), -1))}T00:00:00`, zone).getTime() / 1000,
  ];
}
export function fullPeriod(d: string, kind: string) {
  const base = parseISO(d);
  const week = kind === '周报';
  return [
    iso(week ? startOfWeek(base, { weekStartsOn: 1 }) : startOfMonth(base)),
    iso(week ? endOfWeek(base, { weekStartsOn: 1 }) : endOfMonth(base)),
  ];
}
