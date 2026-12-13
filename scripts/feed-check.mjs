import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  stdin: {
    contents: "export * from './records'; export * from './feedVolume'; export * from './quickOptions';",
    resolveDir: fileURLToPath(new URL('../src/lib/', import.meta.url)),
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const { finishFeedRecord, isFeedStartDraft, isRecordDraft, milkIntake, readDetails, storedDetails, quickOptionEntries }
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
console.log('Feed completion, milk breakdown and note checks passed.');
