import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendUniqueAssets,
  commitSessionReview,
  createInitialTriageState,
  formatFrameCounter,
  formatFrameTag,
  getEffectiveBatchSize,
  getPendingDeleteAssets,
  isBatchComplete,
  swipeTopPhoto,
  toggleRescueAsset,
  undoLastSwipe,
} from '../src/triageEngine.ts';

function makeAssets(count, prefix = 'a') {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    uri: `file:///${prefix}-${i + 1}.jpg`,
    filename: `IMG_${1000 + i}.JPG`,
    width: 1080,
    height: 1440,
    creationTime: 1794643200000 - i * 1000,
  }));
}

test('swipe left marks for delete, swipe right keeps, and undo restores cleanly', () => {
  let state = createInitialTriageState(0, 0, 50);
  state = { ...state, queue: makeAssets(3) };

  state = swipeTopPhoto(state, 'delete');
  assert.equal(state.queue.length, 2);
  assert.equal(state.markedForDelete.length, 1);
  assert.equal(state.markedForDelete[0].id, 'a-1');
  assert.equal(state.batchReviewedCount, 1);

  state = swipeTopPhoto(state, 'keep');
  assert.equal(state.queue.length, 1);
  assert.deepEqual(state.sessionKeptIds, ['a-2']);
  assert.equal(state.totalKeptCount, 1);
  assert.equal(state.batchReviewedCount, 2);

  state = undoLastSwipe(state);
  assert.equal(state.queue[0].id, 'a-2');
  assert.deepEqual(state.sessionKeptIds, []);
  assert.equal(state.totalKeptCount, 0);
  assert.equal(state.batchReviewedCount, 1);

  state = undoLastSwipe(state);
  assert.equal(state.queue[0].id, 'a-1');
  assert.equal(state.markedForDelete.length, 0);
  assert.equal(state.batchReviewedCount, 0);
});

test('end-of-session review supports rescuing photos and archiving kept IDs', () => {
  let state = createInitialTriageState(0, 0, 3);
  state = { ...state, queue: makeAssets(3) };

  state = swipeTopPhoto(state, 'delete');
  state = swipeTopPhoto(state, 'delete');
  state = swipeTopPhoto(state, 'keep');
  assert.equal(isBatchComplete(state, true), true);

  state = toggleRescueAsset(state, 'a-1');
  const pending = getPendingDeleteAssets(state);
  assert.deepEqual(
    pending.map((a) => a.id),
    ['a-2'],
  );

  const committed = commitSessionReview(state, ['a-2']);
  assert.deepEqual(committed.newlyArchivedKeptIds.sort(), ['a-1', 'a-3']);
  assert.equal(committed.state.batchNumber, 2);
  assert.equal(committed.state.batchReviewedCount, 0);
  assert.equal(committed.state.markedForDelete.length, 0);
  assert.deepEqual(committed.state.sessionKeptIds, []);
  assert.equal(committed.state.totalDeletedCount, 1);
  assert.equal(committed.state.totalKeptCount, 2);
});

test('cancelled deletion keeps unrescued marked items intact', () => {
  let state = createInitialTriageState(0, 0, 3);
  state = { ...state, queue: makeAssets(2) };
  state = swipeTopPhoto(state, 'delete');
  state = swipeTopPhoto(state, 'delete');
  state = toggleRescueAsset(state, 'a-1');

  // If a-2 failed/was not deleted while a-1 was rescued:
  const committed = commitSessionReview(state, []);
  assert.deepEqual(committed.newlyArchivedKeptIds, ['a-1']);
  assert.deepEqual(
    committed.state.markedForDelete.map((a) => a.id),
    ['a-2'],
  );
});

test('appendUniqueAssets skips already triaged or queued IDs across pages', () => {
  const existing = makeAssets(2, 'p');
  const incoming = [...makeAssets(3, 'p'), ...makeAssets(2, 'n')];
  const excluded = new Set(['n-1']);
  const merged = appendUniqueAssets(existing, incoming, excluded);

  assert.deepEqual(
    merged.map((a) => a.id),
    ['p-1', 'p-2', 'p-3', 'n-2'],
  );
});

test('frame tags, counters, and effective batch size format accurately', () => {
  assert.equal(formatFrameTag(0), '01A');
  assert.equal(formatFrameTag(13), '14A');
  assert.equal(formatFrameCounter(13, 50), 'FRAME 014 / 050');

  const smallRoll = {
    ...createInitialTriageState(0, 0, 50),
    queue: makeAssets(12),
  };
  assert.equal(getEffectiveBatchSize(smallRoll, false), 12);
  assert.equal(getEffectiveBatchSize(smallRoll, true), 50);
});
