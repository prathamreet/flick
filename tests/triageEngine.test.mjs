import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendUniqueAssets,
  createInitialTriageState,
  formatDuration,
  formatFolderCounter,
  mergeScopesPreservingZero,
  restoreCancelledTrash,
  swipeTopPhoto,
  toggleDoneFolderId,
  undoLastKeep,
} from '../src/triageEngine.ts';

function makeAssets(count, prefix = 'a') {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    uri: `content://media/external/images/media/${i + 1}`,
    filename: `IMG_${1000 + i}.JPG`,
    width: 1080,
    height: 1440,
    creationTime: 1794643200000 - i * 1000,
    mediaType: 'photo',
  }));
}

test('left swipe trashes immediately and clears undo; only Keep can be undone', () => {
  let state = createInitialTriageState(0, 0);
  state = { ...state, queue: makeAssets(3) };

  // Right swipe -> keep, undo available
  state = swipeTopPhoto(state, 'keep');
  assert.equal(state.queue.length, 2);
  assert.equal(state.lastKeptAsset?.id, 'a-1');
  assert.deepEqual(state.sessionKeptIds, ['a-1']);
  assert.equal(state.totalKeptCount, 1);
  assert.equal(state.folderKeptCount, 1);
  assert.equal(state.folderReviewedCount, 1);

  // Undo keep restores a-1
  state = undoLastKeep(state);
  assert.equal(state.queue[0].id, 'a-1');
  assert.equal(state.lastKeptAsset, null);
  assert.deepEqual(state.sessionKeptIds, []);
  assert.equal(state.totalKeptCount, 0);
  assert.equal(state.folderReviewedCount, 0);

  // Keep a-1, then left swipe trash a-2 -> undo MUST NOT restore trashed item or prior keep
  state = swipeTopPhoto(state, 'keep');
  state = swipeTopPhoto(state, 'trash');
  assert.equal(state.queue.length, 1);
  assert.equal(state.queue[0].id, 'a-3');
  assert.equal(state.totalTrashedCount, 1);
  assert.equal(state.folderTrashedCount, 1);
  assert.equal(state.lastKeptAsset, null);

  const afterUndo = undoLastKeep(state);
  assert.equal(afterUndo, state);
  assert.equal(afterUndo.totalTrashedCount, 1);
});

test('restoreCancelledTrash only restores card when system trash prompt is cancelled', () => {
  let state = createInitialTriageState(2, 5);
  const assets = makeAssets(2);
  state = { ...state, queue: assets };

  const target = assets[0];
  state = swipeTopPhoto(state, 'trash');
  assert.equal(state.totalTrashedCount, 6);
  assert.equal(state.queue.length, 1);

  state = restoreCancelledTrash(state, target);
  assert.equal(state.queue[0].id, target.id);
  assert.equal(state.totalTrashedCount, 5);
  assert.equal(state.folderTrashedCount, 0);
  assert.equal(state.folderReviewedCount, 0);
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

test('folder counters and video durations format cleanly', () => {
  assert.equal(formatFolderCounter(0, 142), '1 / 142');
  assert.equal(formatFolderCounter(13, 142), '14 / 142');
  assert.equal(formatFolderCounter(0, 0), '0 ITEMS');
  assert.equal(formatDuration(14), '0:14');
  assert.equal(formatDuration(75), '1:15');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatDuration(0), '');
});

test('folders with 0 remaining items stay visible and done state toggles cleanly', () => {
  const prev = [
    { id: 'all', title: 'All Media', count: 6, photoCount: 5, videoCount: 1 },
    { id: 'camera', title: 'Camera', count: 3, photoCount: 3, videoCount: 0 },
    { id: 'screenshots', title: 'Screenshots', count: 3, photoCount: 2, videoCount: 1 },
  ];
  const freshAfterClearingScreenshots = [
    { id: 'all', title: 'All Media', count: 3, photoCount: 3, videoCount: 0 },
    { id: 'camera', title: 'Camera', count: 3, photoCount: 3, videoCount: 0 },
  ];

  const merged = mergeScopesPreservingZero(
    prev,
    freshAfterClearingScreenshots,
    'screenshots',
  );
  assert.equal(merged.length, 3);
  assert.deepEqual(merged[2], {
    id: 'screenshots',
    title: 'Screenshots',
    count: 0,
    photoCount: 0,
    videoCount: 0,
  });

  let done = toggleDoneFolderId([], 'all');
  assert.deepEqual(done, []);

  done = toggleDoneFolderId(done, 'screenshots');
  assert.deepEqual(done, ['screenshots']);

  done = toggleDoneFolderId(done, 'screenshots');
  assert.deepEqual(done, []);
});

test('edge cases: empty queue swipes, repeated undo, and appendUniqueAssets dedup', () => {
  const empty = createInitialTriageState(4, 2);
  assert.equal(swipeTopPhoto(empty, 'trash'), empty);
  assert.equal(swipeTopPhoto(empty, 'keep'), empty);
  assert.equal(undoLastKeep(empty), empty);

  const items = makeAssets(2);
  let state = { ...empty, queue: items };
  state = swipeTopPhoto(state, 'keep');
  state = undoLastKeep(state);
  assert.equal(undoLastKeep(state), state);

  // Rapid trash after keep must wipe undo and never expose restored trash
  state = swipeTopPhoto(state, 'keep');
  state = swipeTopPhoto(state, 'trash');
  assert.equal(state.lastKeptAsset, null);
  assert.equal(state.totalTrashedCount, 3);
  assert.equal(state.totalKeptCount, 5);
  assert.equal(undoLastKeep(state), state);
});
