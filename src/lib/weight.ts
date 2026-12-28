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

// Outer lines and quartiles from the UK nine-centile chart.
// https://growth.rcpch.ac.uk/integrator/client-specification/#the-uk-nine-centile-chart-format
export const centiles = [0.4, 25, 50, 75, 99.6];
const scores = [-2.67, -0.67, 0, 0.67, 2.67];

// Composite UK term birth weights (Cole et al., 2011), separate from the
// postnatal WHO curves. L.wt, M.wt, S.wt for British1990, sex 2 and 1.
// https://cran.r-universe.dev/sitar/data/ukwhoterm/csv
const termBirth = { girls: [1, 3.36, 0.1408], boys: [1, 3.5, 0.1427] };

export function referenceWeights(sex: WeightReference, day: number) {
  const row = reference[sex][day - firstReferenceDay];
  if (!row) return null;
  const [l, m, s] = row;
  return scores.map(z => m * (l === 0 ? Math.exp(s * z) : (1 + l * s * z) ** (1 / l)));
}

// Standard normal CDF (Abramowitz & Stegun 26.2.17, error < 8e-8).
function normalCdf(z: number) {
  if (z === 0) return 0.5;
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const density = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
  const tail = density * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937
    + t * (-1.821255978 + t * 1.330274429))));
  return z < 0 ? tail : 1 - tail;
}

// Invert the LMS transformation at the measurement's age. The visible
// centile lines are rounded labels and are not interpolation points.
export function weightCentile(sex: WeightReference, point: WeightPoint, weeks?: number) {
  const { day, kg } = point;
  const isTermBirth = point.birth && day === 0 && weeks !== undefined && weeks >= 37 && weeks < 43;
  const row = isTermBirth ? termBirth[sex] : reference[sex][day - correctionDays(weeks) - firstReferenceDay];
  if (!row || !Number.isFinite(kg) || kg <= 0) return null;
  const [l, m, s] = row;
  const z = l === 0 ? Math.log(kg / m) / s : Math.expm1(l * Math.log(kg / m)) / (l * s);
  return normalCdf(z) * 100;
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
  birth?: boolean;
  kg: number;
}

export function weightHistory(records: BabyRecord[], profile: BabyProfile, until: string | null) {
  const points: WeightPoint[] = [];
  for (const record of records) {
    if (record.type !== 'weight' || record.localDraft || isRecordDraft(record) || !Number.isFinite(record.occurredAt)) continue;
    const age = getBabyAge(profile.dateOfBirth, record.occurredAt);
    if (!age.valid || age.future || (until && age.asOfDate > until)) continue;
    const birth = age.babyAgeDays === 0 && record.details.weightKg === profile.birthWeightKg;
    points.push({ id: record.id, day: age.babyAgeDays, date: age.asOfDate, time: record.occurredAt, kg: record.details.weightKg!, birth });
  }
  points.sort((a, b) => a.time! - b.time!);
  const { birthWeightKg, dateOfBirth } = profile;
  if (birthWeightKg !== undefined && isRecordComplete('weight', { weightKg: birthWeightKg })
    && (!until || dateOfBirth <= until) && !points.some(p => p.birth)) {
    points.unshift({ id: 'profile-birth', day: 0, date: dateOfBirth, kg: birthWeightKg, birth: true });
  }
  return points;
}
