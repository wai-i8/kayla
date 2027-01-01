import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  stdin: {
    contents: "export * from './records'; export * from './feedVolume'; export * from './quickOptions'; export { draftInput, readDraft } from './recordDraft';",
    resolveDir: fileURLToPath(new URL('../src/lib/', import.meta.url)),
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const { finishFeedRecord, isFeedStartDraft, isRecordDraft, milkIntake, readDetails, storedDetails, quickOptionEntries,
  draftInput, readDraft, nappyDraftAfterFeed, recordDisplayTime, getFeedMeals, getFeedTimes, getNappyTimes, getRecentFeedTotals, buildFeedVolumeSeries }
  = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const start = {
  type: 'feed', id: 'feed-start-test', status: 'draft', createdAt: 0, occurredAt: 0,
  details: { method: 'formula', amountMl: 100 },
};
assert.ok(isFeedStartDraft(start) && isRecordDraft(start));
const finished = finishFeedRecord(start, 600_000, 'owner');
assert.equal(finished.details.durationMinutes, 10);
assert.equal(finished.details.amountMl, 100);
assert.ok(!('status' in finished));
assert.ok(!isRecordDraft(finished));
assert.ok(!isRecordDraft({ ...finished, status: 'draft' }), 'legacy completed quick feed');
assert.ok(isRecordDraft({ ...finished, status: 'draft', details: {} }));
assert.ok(!isRecordDraft(finishFeedRecord({ ...start, details: { method: 'formula' } }, 60_000, 'owner')));

const now = Date.parse('2026-12-02T00:30Z');
const hour = 3_600_000;
const end = Date.parse('2026-12-02T23:50:12Z');
const quickFinished = amountMl => finishFeedRecord({
  ...start, occurredAt: end - 600_000, createdAt: end - 600_000,
  details: { method: 'formula', amountMl },
}, end, 'owner');
for (const amount of [undefined, 0, 99, 100, NaN, Infinity, 1001]) {
  assert.equal(nappyDraftAfterFeed(quickFinished(amount)), undefined);
}
for (const amount of [100.1, 101, 150]) {
  const planned = nappyDraftAfterFeed(quickFinished(amount));
  assert.equal(planned.type, 'nappy');
  assert.equal(planned.status, 'draft');
  assert.equal(planned.occurredAt, end, 'store a non-future timestamp for Firebase');
  assert.deepEqual(readDraft(planned), { date: '2026-12-03', time: '00:05', nappyType: '', stoolColour: '', note: '' });
  assert.equal(recordDisplayTime(planned), Date.parse('2026-12-03T00:05:00Z'));
  assert.ok(isRecordDraft(planned, end + hour));
  assert.equal(getNappyTimes([planned], end + hour), undefined);
  assert.deepEqual(quickOptionEntries(planned), []);
}
assert.equal(nappyDraftAfterFeed(start), undefined);
assert.equal(nappyDraftAfterFeed({ ...quickFinished(150), type: 'nappy' }), undefined);
assert.equal(nappyDraftAfterFeed({ ...quickFinished(150), details: { method: 'breast', amountMl: 150 } }), undefined);
const feed = (age, amountMl) => ({
  ...finished, occurredAt: now - age, details: { method: 'formula', amountMl },
});
const inProgress = { ...start, occurredAt: now };
const formDraft = { ...draftInput('feed', { date: '2026-12-02', time: '00:25' }, now), id: 'draft' };
const skipped = [inProgress, formDraft, feed(-1, 100), { ...feed(0, 100), type: 'nappy' }];
assert.equal(getFeedTimes(skipped, now), undefined);
assert.deepEqual(getFeedTimes([feed(3 * hour, 20), ...skipped, feed(hour, 63), feed(2 * hour, 101)], now),
  { lastFeedAt: now - hour, nextFeedAt: now + 2 * hour });
const nappy = (age, nappyType = 'wet') => ({
  id: 'test-nappy', type: 'nappy', occurredAt: now - age, createdAt: now, details: { nappyType },
});
const invalidNappies = [feed(0, 100), nappy(-1), nappy(NaN), { ...nappy(0), status: 'draft' }, { ...nappy(0), details: {} }];
assert.equal(getNappyTimes([], now), undefined);
assert.equal(getNappyTimes(invalidNappies, now), undefined);
assert.deepEqual(getNappyTimes([nappy(5 * hour), ...invalidNappies, nappy(hour, 'both'), nappy(2 * hour, 'dirty')], now),
  { lastNappyAt: now - hour, nextNappyAt: now + 3 * hour });
const morning = [feed(5 * 60_000, 63), feed(114 * 60_000, 101), feed(261 * 60_000, 10)];
assert.deepEqual(getRecentFeedTotals(morning, now).map(total => total.amountMl), [164, 164, 164]);
assert.deepEqual(getRecentFeedTotals(morning, now + 7 * 60_000).map(total => total.amountMl), [63, 164, 164]);
const recent = [
  feed(0, 40.7), feed(2 * hour, 59.3), feed(3 * hour, 20), feed(4 * hour, 30),
  feed(4 * hour + 1, 12), feed(-1, 10), feed(hour, undefined),
  { ...start, occurredAt: now },
  { ...feed(hour, 80), id: 'unfinished', status: 'draft' },
  { ...feed(hour, 80), type: 'nappy' },
];
assert.deepEqual(getRecentFeedTotals(recent, now), [
  { hours: 2, amountMl: 100 }, { hours: 3, amountMl: 120 }, { hours: 4, amountMl: 150 },
]);
assert.deepEqual(getRecentFeedTotals(recent, now + 1).map(total => total.amountMl), [50.7, 110, 130]);
assert.deepEqual(getRecentFeedTotals([], now).map(total => total.amountMl), [0, 0, 0]);
const adjusted = { pouredMl: 90, topUpMl: 10, leftoverMl: 20.5 };
const expressed = { ...feed(hour, 79.5), details: { method: 'expressed', milk: adjusted, amountMl: milkIntake(adjusted) } };
assert.deepEqual(getRecentFeedTotals([expressed, { ...finished, status: 'draft', occurredAt: now }], now)
  .map(total => total.amountMl), [179.5, 179.5, 179.5]);

for (const [pouredMl, topUpMl, leftoverMl, total] of [[50, 10, 27, 33], [60.5, 0, 1.2, 59.3], [90, 10, 100, 0]]) {
  const milk = { pouredMl, topUpMl, leftoverMl };
  assert.equal(milkIntake(milk), total);
  const details = { milk, method: 'formula', note: 'First line\nSecond line', ...(total ? { amountMl: total } : {}) };
  const stored = storedDetails(details);
  assert.ok(!('milk' in stored));
  const restored = readDetails('feed', JSON.parse(JSON.stringify(stored)));
  assert.deepEqual(restored, details);
  assert.deepEqual(storedDetails(restored), stored);
  assert.deepEqual(quickOptionEntries({ type: 'feed', details: restored }), [
    { field: 'feedAmountMl', value: pouredMl }, { field: 'feedNote', value: details.note },
  ]);
}
const old = { amountMl: 33, note: 'Original note' };
assert.deepEqual(readDetails('feed', old), old);
assert.deepEqual(storedDetails({ ...old, milk: { pouredMl: 33, topUpMl: 0, leftoverMl: 0 } }), old);

const meals = getFeedMeals([
  ['2026-11-29T12:00Z', 90, 15], // Outside the selected range.
  ['2026-11-30T12:00Z', 100, 60],
  ['2026-11-30T14:00Z', undefined, 12],
  ['2026-12-01T02:00Z', 70, 8],
  ['2026-12-01T04:00Z', 30, undefined],
  ['2026-12-02T07:00Z', 20, 301],
  ['2026-12-07T10:00Z', undefined, 5],
].map(([time, amountMl, durationMinutes]) => ({
  type: 'feed', occurredAt: Date.parse(time), details: { amountMl, durationMinutes },
})));
const series = (grouping) => buildFeedVolumeSeries(meals, { start: '2026-11-30', end: '2026-12-07' }, grouping);
const values = (grouping) => series(grouping).map((point) => [point.amountMl, point.durationMinutes]);
assert.deepEqual(values('meal'), [[100, 60], [null, 12], [70, 8], [30, null], [20, null], [null, 5]]);
assert.deepEqual(values('day').slice(0, 4), [[100, 72], [100, 8], [20, null], [null, null]]);
assert.equal(series('day')[1].untimedMeals, 1);
assert.deepEqual(values('week'), [[220, 80], [null, 5]]);
assert.deepEqual(values('month'), [[100, 72], [120, 13]]);
for (const grouping of ['meal', 'day', 'week', 'month']) {
  assert.equal(series(grouping).reduce((sum, point) => sum + (point.durationMinutes ?? 0), 0), 85);
}
console.log('Feed completion, rolling milk totals, milk breakdown, notes and duration groupings passed.');
