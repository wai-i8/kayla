import type { BabyRecord } from '../types';
import { dateInputValue } from './date';

export const earliestFeedDate = '2020-01-01';

export type FeedGrouping = 'meal' | 'day' | 'week' | 'month';
export type FeedPeriod = 'today' | 'yesterday' | '7days' | '30days' | 'thisMonth' | 'all' | 'date' | 'custom';

export interface FeedDateRange {
  start: string;
  end: string;
}

interface FeedMeal {
  date: string;
  occurredAt: number;
  seconds: number | null;
}

export interface FeedDurationPoint extends FeedDateRange {
  occurredAt?: number;
  seconds: number | null;
  timedMeals: number;
}

const calendarDay = 86_400_000;

// These UTC dates are calendar labels. The original records are assigned UK dates first.
function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * calendarDay).toISOString().slice(0, 10);
}

function bucketStart(date: string, grouping: Exclude<FeedGrouping, 'meal'>) {
  if (grouping === 'month') return `${date.slice(0, 7)}-01`;
  if (grouping === 'week') return addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
  return date;
}

function nextBucket(date: string, grouping: Exclude<FeedGrouping, 'meal'>) {
  if (grouping === 'month') {
    const next = new Date(date);
    next.setUTCMonth(next.getUTCMonth() + 1);
    return next.toISOString().slice(0, 10);
  }
  return addDays(date, grouping === 'week' ? 7 : 1);
}

export function getFeedMeals(records: BabyRecord[]): FeedMeal[] {
  return records
    .filter((record) => record.type === 'feed' && Number.isFinite(new Date(record.occurredAt).getTime()))
    .map((record) => {
      const minutes = record.details?.durationMinutes;
      const seconds = typeof minutes === 'number' && minutes > 0 && minutes <= 300 ? Math.round(minutes * 60) : 0;
      return {
        date: dateInputValue(record.occurredAt),
        occurredAt: record.occurredAt,
        seconds: seconds > 0 ? seconds : null,
      };
    })
    .sort((a, b) => a.occurredAt - b.occurredAt);
}

function isSelectableDate(date: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= earliestFeedDate && date <= today && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date;
}

export function getFeedDateRange(period: FeedPeriod, today: string, custom: FeedDateRange, firstMeal?: string): FeedDateRange | null {
  switch (period) {
    case 'today': return { start: today, end: today };
    case 'yesterday': {
      const yesterday = addDays(today, -1);
      return { start: yesterday, end: yesterday };
    }
    case '7days': return { start: addDays(today, -6), end: today };
    case '30days': return { start: addDays(today, -29), end: today };
    case 'thisMonth': return { start: bucketStart(today, 'month'), end: today };
    case 'all': return { start: firstMeal && firstMeal < today ? firstMeal : today, end: today };
    case 'date': return isSelectableDate(custom.start, today) ? { start: custom.start, end: custom.start } : null;
    case 'custom': return custom.start <= custom.end && isSelectableDate(custom.start, today) && isSelectableDate(custom.end, today) ? custom : null;
  }
}

export function buildFeedDurationSeries(meals: FeedMeal[], range: FeedDateRange, grouping: FeedGrouping): FeedDurationPoint[] {
  const inRange = meals.filter(({ date }) => date >= range.start && date <= range.end);
  if (grouping === 'meal') {
    return inRange.map(({ date, occurredAt, seconds }) => ({
      start: date,
      end: date,
      occurredAt,
      seconds,
      timedMeals: seconds === null ? 0 : 1,
    }));
  }

  const totals = new Map<string, { seconds: number; timedMeals: number }>();
  for (const { date, seconds } of inRange) {
    if (seconds === null) continue;
    const start = bucketStart(date, grouping);
    const total = totals.get(start) ?? { seconds: 0, timedMeals: 0 };
    total.seconds += seconds;
    total.timedMeals += 1;
    totals.set(start, total);
  }

  const points: FeedDurationPoint[] = [];
  for (let start = bucketStart(range.start, grouping); start <= range.end;) {
    const next = nextBucket(start, grouping);
    const end = addDays(next, -1);
    const total = totals.get(start);
    points.push({
      start: start < range.start ? range.start : start,
      end: end > range.end ? range.end : end,
      seconds: total?.seconds ?? null,
      timedMeals: total?.timedMeals ?? 0,
    });
    start = next;
  }
  return points;
}
