import type { BabyRecord, NewRecordInput, RecordType } from '../types';
import { canonicalMedicineConcentration, parseMedicineConcentration } from './medicine';
import { estimatedSleepEndAt } from './sleep';
import { dateInputValue, timeInputValue } from './date';
import { draftInput, formTimestamp, readDraft } from './recordDraft';

type RecordDetails = BabyRecord['details'];
export const feedStartIdPrefix = 'feed-start-';

function isQuickFeed(record: BabyRecord) {
  const id = record.id.startsWith('demo-') ? record.id.slice(5) : record.id;
  return record.type === 'feed' && id.startsWith(feedStartIdPrefix);
}

export function isFeedStartDraft(record: BabyRecord) {
  return isQuickFeed(record) && record.status === 'draft' && record.updatedAt === undefined;
}

export function finishFeedRecord<T extends Omit<BabyRecord, 'id'>>(record: T, clickedAt: number, userId: string) {
  const endedAt = Math.max(clickedAt, record.occurredAt, record.createdAt);
  const minutes = Math.max(1, Math.floor(endedAt / 60_000) - Math.floor(record.occurredAt / 60_000));
  const draft = readDraft(record);
  if (draft || minutes > 300) {
    const input = draftInput('feed', {
      method: 'formula', pouredMl: String(record.details?.amountMl ?? ''), ...draft,
      date: dateInputValue(endedAt), time: timeInputValue(endedAt), start: timeInputValue(record.occurredAt), duration: minutes,
    }, endedAt);
    return { ...record, ...input, occurredAt: endedAt, updatedAt: endedAt, updatedBy: userId };
  }
  const finished = {
    ...record,
    occurredAt: endedAt,
    updatedAt: endedAt,
    updatedBy: userId,
    details: { ...record.details, ...(minutes <= 300 ? { durationMinutes: minutes } : {}) },
  };
  if (isRecordComplete('feed', finished.details)) delete finished.status;
  return finished;
}

/**
 * Plan a nappy check, not a completed nappy change, after a measured quick feed.
 * The draft envelope preserves the future time without writing an invalid
 * future occurredAt to Firebase. It also keeps the draft out of daily totals.
 */
export function nappyDraftAfterFeed(record: Pick<BabyRecord, 'type' | 'occurredAt' | 'status' | 'details'>): NewRecordInput | undefined {
  const { amountMl, method } = record.details;
  if (record.type !== 'feed' || record.status === 'draft' || (method !== 'formula' && method !== 'expressed')
    || !isNumberInRange(amountMl, 0, 1000) || amountMl! <= 100 || !Number.isFinite(record.occurredAt)) return;
  const due = record.occurredAt + 15 * 60_000;
  return draftInput('nappy', {
    date: dateInputValue(due), time: timeInputValue(due), nappyType: '', stoolColour: '', note: '',
  }, record.occurredAt);
}

const weightFormatter = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export function formatWeightKg(weight: number) {
  return weightFormatter.format(weight);
}

function isNumberInRange(value: unknown, minimum: number, maximum: number) {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= minimum
    && value <= maximum;
}

function hasText(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasCanonicalMedicineConcentration(value: unknown) {
  if (typeof value !== 'string') return false;
  const parsed = parseMedicineConcentration(value);
  if (!parsed) return false;

  return value === canonicalMedicineConcentration({
    ...parsed,
    medicineAmount: 1,
    medicineAmountUnit: parsed.medicineConcentrationPerUnit,
  });
}

/**
 * Determines whether a record contains the minimum useful information for its
 * type. Optional fields (such as notes and feed duration) do not affect this
 * result unless the record type explicitly allows duration in place of amount.
 */
export function isRecordComplete(type: RecordType, details: RecordDetails = {}) {
  if (type === 'feed') {
    if (details.method === 'breast') {
      return details.side === 'left' || details.side === 'right' || details.side === 'both';
    }
    if (details.method === 'formula' || details.method === 'expressed') {
      return isNumberInRange(details.amountMl, 1, 1000)
        || isNumberInRange(details.durationMinutes, 1, 300);
    }
    return false;
  }

  if (type === 'nappy') {
    return details.nappyType === 'wet'
      || details.nappyType === 'dirty'
      || details.nappyType === 'both';
  }
  if (type === 'temperature') return isNumberInRange(details.valueCelsius, 30, 45);
  if (type === 'sleep') return isNumberInRange(details.sleepMinutes, 1, 1440);
  if (type === 'medicine') {
    return hasText(details.medicineName)
      && hasCanonicalMedicineConcentration(details.concentration)
      && isNumberInRange(details.doseMl, Number.MIN_VALUE, 100);
  }
  if (type === 'weight') return isNumberInRange(details.weightKg, 0.3, 30);
  return hasText(details.note);
}

export function getNappyTimes(records: BabyRecord[], now: number) {
  let lastNappyAt: number | undefined;
  for (const record of records) {
    if (record.type !== 'nappy' || !Number.isFinite(record.occurredAt) || record.occurredAt > now) continue;
    if (lastNappyAt !== undefined && record.occurredAt <= lastNappyAt) continue;
    if (!readDraft(record) && !isRecordDraft(record, now)) lastNappyAt = record.occurredAt;
  }
  return lastNappyAt === undefined ? undefined : { lastNappyAt, nextNappyAt: lastNappyAt + 4 * 3_600_000 };
}

export function recordDisplayTime(record: BabyRecord) {
  const fields = readDraft(record);
  if (fields) {
    const time = formTimestamp(fields.date, fields.time);
    if (Number.isFinite(time)) return time;
  }
  return estimatedSleepEndAt(record) ?? record.occurredAt;
}

/** Pending sleep counts as complete once its scheduled end has passed. */
export function isRecordDraft(record: BabyRecord, now = Date.now()) {
  const end = estimatedSleepEndAt(record);
  if (end !== undefined) return end > now;
  if (!isRecordComplete(record.type, record.details)) return true;
  // Earlier versions left the draft flag on completed quick feeds.
  return record.status === 'draft' && !(isQuickFeed(record) && record.updatedAt !== undefined);
}
