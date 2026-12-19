import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  stdin: {
    contents: "export * from './recordDraft'; export * from './records'; export * from './feedVolume'; export * from './quickOptions';",
    resolveDir: fileURLToPath(new URL('../src/lib/', import.meta.url)),
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const { draftInput, readDraft, quickFeedInput, finishFeedRecord, isRecordDraft, recordDisplayTime,
  getFeedMeals, quickOptionEntries, storedDetails, readDetails, formTimestamp }
  = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const now = Date.parse('2026-12-19T01:04:59Z');
const dates = { date: '2026-12-19', time: '10:00' };
for (const [type, fields] of [
  ['sleep', { ...dates, start: '01:05', duration: 535 }],
  ['feed', { ...dates, pouredMl: '60.5', topUpMl: '0', leftoverMl: '80' }],
  ['weight', { ...dates, weightKg: '0' }],
  ['temperature', { ...dates, temperature: '-1', measurementSite: '耳探' }],
  ['medicine', { ...dates, medicineAmount: '2.5', medicineAmountUnit: '滴', medicineConcentrationPerUnit: 'mL' }],
  ['nappy', { date: '', time: '', nappyType: 'dirty', stoolColour: 'green' }],
  ['note', { date: '', time: '07:00', note: '原文\n[KAYLA mL: 100 + 0 - 12]' }],
]) {
  const input = draftInput(type, fields, now);
  const stored = JSON.parse(JSON.stringify({ ...input, details: storedDetails(input.details) }));
  assert.ok(stored.occurredAt <= now && stored.details.note.length <= 1000);
  const record = { ...stored, id: 'test', details: readDetails(type, stored.details) };
  assert.deepEqual(readDraft(record), fields);
  assert.equal(isRecordDraft(record, now), true);
  assert.deepEqual(quickOptionEntries(input), []);
  assert.deepEqual(getFeedMeals([record]), []);
  if (type === 'sleep') assert.equal(recordDisplayTime(record), Date.parse('2026-12-19T10:00Z'));
}

for (const note of ['ordinary note', '\n[KAYLA draft 1] invalid', '\n[KAYLA draft 1] {}']) {
  assert.equal(readDraft({ status: 'draft', details: { note } }), undefined);
}
assert.ok(Number.isNaN(formTimestamp('2026-03-29', '01:30')));
assert.equal(quickFeedInput('80.5', now).details.amountMl, 80.5);
const start = { ...quickFeedInput('1002', now), id: 'feed-start-test', createdAt: now };
const finished = finishFeedRecord(start, now + 600_000, 'test');
assert.equal(readDraft(finished).pouredMl, '1002');
assert.equal(readDraft(finished).duration, 10);
assert.ok(isRecordDraft(finished));
console.log('Draft round trips, display times, quick feeds and exclusion from presets and totals passed.');
