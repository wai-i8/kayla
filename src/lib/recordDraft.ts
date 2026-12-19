import type { BabyRecord, MedicineActiveUnit, MedicineAdministrationUnit, NewRecordInput, RecordType } from '../types';
import { dateInputValue, inputsToTimestamp, timeInputValue } from './date';

type Details = BabyRecord['details'];
export interface RecordDraft {
  date: string;
  time: string;
  start?: string;
  duration?: number;
  method?: Details['method'] | '';
  side?: Details['side'] | '';
  pouredMl?: string;
  topUpMl?: string;
  leftoverMl?: string;
  nappyType?: Details['nappyType'] | '';
  stoolColour?: string;
  temperature?: string;
  measurementSite?: string;
  medicineName?: string;
  medicineConcentrationAmount?: string;
  medicineConcentrationUnit?: MedicineActiveUnit;
  medicineConcentrationPerAmount?: string;
  medicineConcentrationPerUnit?: MedicineAdministrationUnit;
  medicineAmount?: string;
  medicineAmountUnit?: MedicineAdministrationUnit;
  weightKg?: string;
  note?: string;
}

// The shared database accepts free text in a draft note, but only validated
// measurements in typed fields. A leading newline distinguishes this envelope
// from ordinary notes, which are trimmed before storage.
const prefix = '\n[KAYLA draft 1] ';

export function draftInput(type: RecordType, fields: RecordDraft, now: number): NewRecordInput {
  const timestamp = formTimestamp(fields.date, fields.time);
  return {
    type, status: 'draft',
    occurredAt: timestamp >= Date.UTC(2020, 0, 1) && timestamp <= now ? timestamp : now,
    details: { note: prefix + JSON.stringify(fields) },
  };
}

export function readDraft(record: Pick<NewRecordInput, 'status' | 'details'>): RecordDraft | undefined {
  const note = record.details?.note;
  if (record.status !== 'draft' || !note?.startsWith(prefix)) return;
  try {
    const fields = JSON.parse(note.slice(prefix.length));
    if (typeof fields?.date !== 'string' || typeof fields.time !== 'string') return;
    if (Object.entries(fields).some(([key, value]) => key === 'duration'
      ? !Number.isFinite(value) : typeof value !== 'string')) return;
    return fields;
  } catch {
    return;
  }
}

// Empty inputs and skipped local times must round-trip without being normalized.
export function formTimestamp(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d\d:\d\d$/.test(time)) return NaN;
  const stamp = inputsToTimestamp(date, time);
  return Number.isFinite(stamp) && dateInputValue(stamp) === date && timeInputValue(stamp) === time ? stamp : NaN;
}

export function quickFeedInput(amount: string, now: number): NewRecordInput {
  const amountMl = amount ? Number(amount) : undefined;
  if (amountMl !== undefined && !(amountMl >= 1 && amountMl <= 1000 && Number.isInteger(amountMl * 10))) {
    return { ...draftInput('feed', {
      date: dateInputValue(now), time: timeInputValue(now), start: timeInputValue(now), method: 'formula', pouredMl: amount,
    }, now), feedStarted: true, occurredAt: now };
  }
  return { type: 'feed', occurredAt: now, feedStarted: true, status: 'draft', details: { method: 'formula', amountMl } };
}
