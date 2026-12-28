import type { BabyProfile, BabyRecord } from '../types';
import reference from '../data/whoWeightForAge.json';
import { getBabyAge } from './babyAge';
import { isRecordComplete, isRecordDraft } from './records';

// WHO Child Growth Standards, weight-for-age, expanded z-score workbooks.
// whoWeightForAge.json contains columns L, M, S in day order from 14 to 1461.
// https://www.who.int/tools/child-growth-standards/standards/weight-for-age
export type WeightReference = keyof typeof reference;
export const firstReferenceDay = 14;
export const lastReferenceDay = firstReferenceDay + reference.girls.length - 1;

// UK nine-centile chart labels and SDS, in ascending order.
// https://growth.rcpch.ac.uk/integrator/client-specification/#the-uk-nine-centile-chart-format
export const centiles = [0.4, 2, 9, 25, 50, 75, 91, 98, 99.6];
const scores = [-2.67, -2, -1.33, -0.67, 0, 0.67, 1.33, 2, 2.67];

export function referenceWeights(sex: WeightReference, day: number) {
  const row = reference[sex][day - firstReferenceDay];
  if (!row) return null;
  const [l, m, s] = row;
  return scores.map(z => m * (l === 0 ? Math.exp(s * z) : (1 + l * s * z) ** (1 / l)));
}

// As on the UK paper chart, term babies use age since birth. For preterm
// babies shift the reference to the estimated due date (whole weeks only).
export function correctionDays(weeks?: number) {
  return weeks !== undefined && weeks >= 20 && weeks < 37 ? Math.round((40 - weeks) * 7) : 0;
}

export interface WeightPoint {
  id: string;
  day: number;
  date: string;
  time?: number;
  kg: number;
}

export function weightHistory(records: BabyRecord[], profile: BabyProfile, until: string | null) {
  const points: WeightPoint[] = [];
  for (const record of records) {
    if (record.type !== 'weight' || record.localDraft || isRecordDraft(record) || !Number.isFinite(record.occurredAt)) continue;
    const age = getBabyAge(profile.dateOfBirth, record.occurredAt);
    if (!age.valid || age.future || (until && age.asOfDate > until)) continue;
    points.push({ id: record.id, day: age.babyAgeDays, date: age.asOfDate, time: record.occurredAt, kg: record.details.weightKg! });
  }
  points.sort((a, b) => a.time! - b.time!);
  const { birthWeightKg, dateOfBirth } = profile;
  if (birthWeightKg !== undefined && isRecordComplete('weight', { weightKg: birthWeightKg })
    && (!until || dateOfBirth <= until) && !points.some(p => p.day === 0 && p.kg === birthWeightKg)) {
    points.unshift({ id: 'profile-birth', day: 0, date: dateOfBirth, kg: birthWeightKg });
  }
  return points;
}
