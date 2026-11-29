import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendUniqueAssets,
  createInitialTriageState,
  formatFrameCounter,
  formatFrameTag,
  getEffectiveBatchSize,
  swipeTopPhoto,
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

test('left swipe trashes immediately, right keeps, undo restores cleanly', () => {
  let state = createInitialTriageState(0, 0, 50);
  state = { ...state, queue: makeAssets(3) };

  // Left swipe → trash
  state = swipeTopPhoto(state, 'trash');
  assert.equal(state.queue.length, 2);
  assert.equal(state.totalTrashedCount, 1);
  assert.equal(state.history[0].action, 'trash');
  assert.equal(state.history[0].asset.id, 'a-1');
  assert.equal(state.batchReviewedCount, 1);

  // Right swipe → keep
  state = swipeTopPhoto(state, 'keep');
  assert.equal(state.queue.length, 1);
  assert.deepEqual(state.sessionKeptIds, ['a-2']);
  assert.equal(state.totalKeptCount, 1);
  assert.equal(state.batchReviewedCount, 2);

  // Undo keep
  state = undoLastSwipe(state);
  assert.equal(state.queue[0].id, 'a-2');
  assert.deepEqual(state.sessionKeptIds, []);
  assert.equal(state.totalKeptCount, 0);
  assert.equal(state.batchReviewedCount, 1);

  // Undo trash → photo back in queue, count decremented
  state = undoLastSwipe(state);
  assert.equal(state.queue[0].id, 'a-1');
  assert.equal(state.totalTrashedCount, 0);
  assert.equal(state.batchReviewedCount, 0);
});

test('undo on empty history is a no-op', () => {
  const state = createInitialTriageState(0, 0, 50);
  const after = undoLastSwipe(state);
  assert.equal(after, state);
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

test('totalTrashedCount and totalKeptCount are independent', () => {
  let state = createInitialTriageState(5, 3, 50);
  state = { ...state, queue: makeAssets(2) };

  state = swipeTopPhoto(state, 'trash');
  assert.equal(state.totalTrashedCount, 4);
  assert.equal(state.totalKeptCount, 5);

  state = swipeTopPhoto(state, 'keep');
  assert.equal(state.totalKeptCount, 6);
  assert.equal(state.totalTrashedCount, 4);
});
