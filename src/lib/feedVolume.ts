import type { BabyRecord } from '../types';
import { dateInputValue } from './date';
import { readDraft } from './recordDraft';
import { isFeedStartDraft, isRecordDraft } from './records';

type Details = BabyRecord['details'];

export function milkIntake({ pouredMl, topUpMl, leftoverMl }: NonNullable<Details['milk']>) {
  return Number((pouredMl + topUpMl - leftoverMl).toFixed(1));
}

// The shared database accepts only amountMl and note for bottle volumes.
// Keep adjustments in a tagged final line, separate from the caregiver's note.
const milkLine = /(?:^|\n)\[KAYLA mL: (\d+(?:\.\d)?) \+ (\d+(?:\.\d)?) - (\d+(?:\.\d)?)\]$/;

export function storedDetails({ milk, ...details }: Details): Details {
  if (milk && (milk.topUpMl || milk.leftoverMl || milkLine.test(details.note ?? ''))) {
    const line = `[KAYLA mL: ${milk.pouredMl} + ${milk.topUpMl} - ${milk.leftoverMl}]`;
    details.note = details.note ? `${details.note}\n${line}` : line;
  }
  return details;
}

export function readDetails(type: BabyRecord['type'], details: Details = {}): Details {
  if (type !== 'feed' || !details.note) return details;
  const match = milkLine.exec(details.note);
  if (!match) return details;
  const milk = { pouredMl: Number(match[1]), topUpMl: Number(match[2]), leftoverMl: Number(match[3]) };
  const amount = milkIntake(milk);
  if (milk.pouredMl < 1 || milk.pouredMl > 1000 || milk.topUpMl > 1000 || amount < 0 || amount > 1000
    || (amount >= 1 ? amount : undefined) !== details.amountMl) return details;
  return { ...details, milk, note: details.note.slice(0, match.index) || undefined };
}

export const earliestFeedDate = '2020-01-01';

export const recentFeedHours = [2, 3, 4] as const;
const longestFeedWindow = Math.max(...recentFeedHours) * 3_600_000;

export function getFeedTimes(records: BabyRecord[], now: number) {
  let lastFeedAt: number | undefined;
  for (const record of records) {
    if (record.type !== 'feed' || !Number.isFinite(record.occurredAt) || record.occurredAt > now) continue;
    if (lastFeedAt !== undefined && record.occurredAt <= lastFeedAt) continue;
    if (!isFeedStartDraft(record) && !readDraft(record)) lastFeedAt = record.occurredAt;
  }
  return lastFeedAt === undefined ? undefined : { lastFeedAt, nextFeedAt: lastFeedAt + 3 * 3_600_000 };
}

export function getRecentFeedTotals(records: BabyRecord[], now: number) {
  const totals = recentFeedHours.map(hours => ({ hours, amountMl: 0 }));
  for (const record of records) {
    const age = now - record.occurredAt;
    if (record.type !== 'feed' || age < 0 || age > longestFeedWindow || isRecordDraft(record, now)) continue;
    const amount = record.details.amountMl;
    if (amount === undefined || !Number.isFinite(amount) || amount < 1 || amount > 1000) continue;
    for (const total of totals) {
      if (age <= total.hours * 3_600_000) total.amountMl += amount;
    }
  }
  return totals.map(({ hours, amountMl }) => ({ hours, amountMl: Number(amountMl.toFixed(1)) }));
}

export type FeedGrouping = 'meal' | 'day' | 'week' | 'month';
export type FeedPeriod = 'today' | 'yesterday' | '7days' | '30days' | 'thisMonth' | 'all' | 'date' | 'custom';

export interface FeedDateRange {
  start: string;
  end: string;
}

interface FeedMeal {
  date: string;
  occurredAt: number;
  amountMl: number | null;
  durationMinutes: number | null;
}

interface FeedTotals {
  amountMl: number | null;
  durationMinutes: number | null;
  measuredMeals: number;
  unmeasuredMeals: number;
  untimedMeals: number;
}

export interface FeedVolumePoint extends FeedDateRange, FeedTotals {
  occurredAt?: number;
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
    .filter((record) => record.type === 'feed' && !readDraft(record) && Number.isFinite(new Date(record.occurredAt).getTime()))
    .map((record) => {
      const amountMl = record.details?.amountMl;
      const minutes = record.details?.durationMinutes;
      return {
        date: dateInputValue(record.occurredAt),
        occurredAt: record.occurredAt,
        amountMl: typeof amountMl === 'number' && amountMl >= 1 && amountMl <= 1000 ? amountMl : null,
        durationMinutes: typeof minutes === 'number' && minutes >= 1 && minutes <= 300 ? minutes : null,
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

export function buildFeedVolumeSeries(meals: FeedMeal[], range: FeedDateRange, grouping: FeedGrouping): FeedVolumePoint[] {
  const inRange = meals.filter(({ date }) => date >= range.start && date <= range.end);
  if (grouping === 'meal') {
    return inRange.map(({ date, occurredAt, amountMl, durationMinutes }) => ({
      start: date,
      end: date,
      occurredAt,
      amountMl,
      durationMinutes,
      measuredMeals: amountMl === null ? 0 : 1,
      unmeasuredMeals: amountMl === null ? 1 : 0,
      untimedMeals: durationMinutes === null ? 1 : 0,
    }));
  }

  const empty: FeedTotals = { amountMl: null, durationMinutes: null, measuredMeals: 0, unmeasuredMeals: 0, untimedMeals: 0 };
  const totals = new Map<string, FeedTotals>();
  for (const { date, amountMl, durationMinutes } of inRange) {
    const start = bucketStart(date, grouping);
    const total = totals.get(start) ?? { ...empty };
    if (amountMl === null) {
      total.unmeasuredMeals += 1;
    } else {
      total.amountMl = (total.amountMl ?? 0) + amountMl;
      total.measuredMeals += 1;
    }
    if (durationMinutes === null) {
      total.untimedMeals += 1;
    } else {
      total.durationMinutes = (total.durationMinutes ?? 0) + durationMinutes;
    }
    totals.set(start, total);
  }

  const points: FeedVolumePoint[] = [];
  for (let start = bucketStart(range.start, grouping); start <= range.end;) {
    const next = nextBucket(start, grouping);
    const end = addDays(next, -1);
    points.push({
      start: start < range.start ? range.start : start,
      end: end > range.end ? range.end : end,
      ...(totals.get(start) ?? empty),
    });
    start = next;
  }
  return points;
}
