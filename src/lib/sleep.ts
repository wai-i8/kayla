import type { Translate } from '../i18n/locale';
import type { BabyRecord } from '../types';

/** Sleep estimates are drafts with a duration and a recorded start in occurredAt. */
export function estimatedSleepEndAt(record: Pick<BabyRecord, 'type' | 'status' | 'details' | 'occurredAt'>) {
  const minutes = record.details?.sleepMinutes;
  if (record.type !== 'sleep' || record.status !== 'draft' || typeof minutes !== 'number' || minutes < 1 || minutes > 1440 || !Number.isFinite(minutes)) {
    return undefined;
  }
  return record.occurredAt + minutes * 60_000;
}

export function formatSleepDuration(minutes: number, t: Translate) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const minutesLabel = t('{0} 分鐘', Number(remainder.toFixed(3)));
  if (!hours) return minutesLabel;
  const hoursLabel = t('{0} 小時', hours);
  return remainder ? `${hoursLabel} ${minutesLabel}` : hoursLabel;
}
