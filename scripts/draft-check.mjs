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
  getFeedMeals, quickOptionEntries, noteParts, toggleNoteOption, storedDetails, readDetails, formTimestamp }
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

const phrases = ['換緊期間再屙尿', '用左屁屁膏', '少量尿'];
const combined = phrases.reduce(toggleNoteOption, '');
assert.deepEqual(noteParts(combined), phrases);
assert.equal(combined, phrases.join(' | '));
const legacy = phrases.join(' \u00b7 ');
assert.deepEqual(noteParts(legacy), phrases);
assert.deepEqual(noteParts(phrases[0] + ' \u00b7 ' + phrases[1] + ' | ' + phrases[2]), phrases);
assert.equal(toggleNoteOption(legacy, phrases[1]), [phrases[0], phrases[2]].join(' | '));
assert.equal(toggleNoteOption(phrases.slice(0, 2).join(' \u00b7 '), phrases[2]), combined);
assert.equal(toggleNoteOption(combined, legacy), '');
assert.equal(toggleNoteOption(combined, phrases[1]), '換緊期間再屙尿 | 少量尿');
assert.equal(toggleNoteOption(phrases[0], phrases[0]), '');
const manual = '少量尿，待觀察\n再檢查';
assert.equal(toggleNoteOption(toggleNoteOption(manual, phrases[2]), phrases[2]), manual);
assert.equal(toggleNoteOption(combined, combined), '');
for (const type of ['nappy', 'feed', 'temperature', 'sleep', 'medicine', 'weight', 'note']) {
  const input = draftInput(type, { ...dates, note: combined }, now);
  assert.equal(readDraft(input).note, combined);
  assert.deepEqual(quickOptionEntries(input), []);
  const field = type === 'note' ? 'noteContent' : type + 'Note';
  assert.deepEqual(quickOptionEntries({ type, details: { note: combined } }), phrases.map(value => ({ field, value })));
  assert.deepEqual(quickOptionEntries({ type, details: { note: legacy } }), phrases.map(value => ({ field, value })));
}
console.log('Draft round trips, display times, quick feeds, note selection and preset checks passed.');
