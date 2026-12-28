import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/lib/weight.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const { referenceWeights, weightCentile, weightHistory, correctionDays, centiles } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

assert.deepEqual(centiles, [0.4, 25, 50, 75, 99.6]);
for (const sex of ['girls', 'boys']) {
  assert.equal(referenceWeights(sex, 13), null);
  assert.equal(referenceWeights(sex, 1462), null);
  for (let day = 14; day <= 1461; day++) {
    const values = referenceWeights(sex, day);
    assert.equal(values.length, 5);
    assert.ok(values.every((kg, i) => Number.isFinite(kg) && kg > (values[i - 1] ?? 0)));
    values.forEach((kg, i) => {
      // UK chart labels round the centiles corresponding to the fixed SDS.
      assert.ok(Math.abs(weightCentile(sex, { kg, day }) - centiles[i]) < 0.15);
    });
  }
}
// Independent checks against SD2neg, SD0 and SD2 in WHO expanded tables (kg).
for (const [sex, day, expected] of [
  ['girls', 14, [2.653, 3.569, 4.712]], ['boys', 14, [2.798, 3.753, 4.931]],
  ['girls', 180, [5.703, 7.265, 9.295]], ['boys', 365, [7.741, 9.646, 11.983]],
  ['girls', 1461, [12.323, 16.070, 21.508]], ['boys', 1461, [12.713, 16.349, 21.181]],
]) {
  const values = referenceWeights(sex, day);
  assert.equal(Number(values[2].toFixed(3)), expected[1]);
  // The removed +/-2 SD lines still correspond to the same centiles.
  assert.ok(Math.abs(weightCentile(sex, { day, kg: expected[0] }) - 2.275) < 0.01);
  assert.ok(Math.abs(weightCentile(sex, { day, kg: expected[2] }) - 97.725) < 0.01);
}
assert.deepEqual(referenceWeights('girls', 15).slice(1, 4).map(v => v.toFixed(2)), ['3.27', '3.61', '3.96']);
// Independently computed with Python statistics.NormalDist.cdf.
assert.equal(weightCentile('girls', { day: 15, kg: 3.54 }).toFixed(4), '44.8482');
assert.equal(weightCentile('boys', { day: 15, kg: 3.54 }).toFixed(4), '31.1961');
assert.equal(weightCentile('girls', { day: 50, kg: 3.54 }, 35).toFixed(4), '44.8482');
assert.equal(weightCentile('girls', { day: 48, kg: 3.54 }, 35), null);
assert.equal(weightCentile('girls', { day: 13, kg: 3.54 }), null);
assert.equal(weightCentile('girls', { day: 1462, kg: 16 }), null);
assert.ok(weightCentile('girls', { day: 15, kg: 1.5 }) < 0.1);
assert.ok(weightCentile('girls', { day: 15, kg: 7 }) > 99.9);
assert.equal(correctionDays(), 0);
assert.equal(correctionDays(37), 0);
assert.equal(correctionDays(35), 35);

const profile = { name: 'Test', dateOfBirth: '2026-03-20', birthWeightKg: 3.18 };
const record = (id, time, weightKg) => ({ id, type: 'weight', occurredAt: Date.parse(time), details: { weightKg } });
const early = record('early', '2026-04-02T23:15Z', 3.52); // 3 April UK time, after the DST change.
const late = record('late', '2026-04-03T11:10Z', 3.57);
const records = [
  late, early, record('before', '2026-03-19T22:00Z', 3.2),
  { ...late, status: 'draft' }, { ...late, localDraft: true }, { ...late, type: 'note' },
  { ...early, details: {} }, { ...early, details: { weightKg: 0 } },
];
const points = weightHistory(records, profile, null);
assert.deepEqual(points.map(p => [p.day, p.kg]), [[0, 3.18], [14, 3.52], [14, 3.57]]);
assert.equal(weightHistory(records, profile, '2026-04-02').length, 1);
assert.equal(weightHistory(records, profile, '2026-04-03').length, 3);
assert.equal(weightHistory([], { ...profile, birthWeightKg: undefined }, null).length, 0);
const birth = record('birth', '2026-03-20T10:00Z', 3.18);
assert.deepEqual(weightHistory([birth], profile, null).map(p => p.id), ['birth']);
assert.equal(weightCentile('girls', points[0], 39), weightCentile('girls', weightHistory([birth], profile, null)[0], 39));
assert.equal(weightCentile('girls', { day: 0, kg: 3.36, birth: true }, 37), 50);
assert.equal(weightCentile('boys', { day: 0, kg: 3.5, birth: true }, 42), 50);
assert.equal(weightCentile('girls', { day: 0, kg: 3.36 }, 39), null);
assert.equal(weightCentile('girls', points[0], 36), null);
assert.equal(weightCentile('girls', points[0]), null);
console.log('Weight references, birth weight, UK dates, same-day measurements and draft exclusions passed.');
