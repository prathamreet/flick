import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendUniqueAssets,
  chunkArray,
  clearBucket,
  clearKeptForFolder,
  commitBucketTrash,
  countAllKeptIds,
  countBucketForScope,
  createInitialTriageState,
  formatDuration,
  formatFolderCounter,
  getExcludedIdsForScope,
  LEGACY_KEPT_FOLDER_KEY,
  mergeKeptForFolder,
  mergeScopesPreservingZero,
  removeKeptIdForFolder,
  rescueFromBucket,
  swipeTopPhoto,
  toggleDoneFolderId,
  undoLastKeep,
} from '../src/triageEngine.ts';

function makeAssets(count, prefix = 'a', albumId = 'cam') {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    uri: `content://media/external/images/media/${i + 1}`,
    filename: `IMG_${1000 + i}.JPG`,
    width: 1080,
    height: 1440,
    creationTime: 1794643200000 - i * 1000,
    mediaType: 'photo',
    albumId,
  }));
}

test('left swipe queues into Trash Bucket, clears keep undo, and commits batch to Recycle Bin', () => {
  let state = createInitialTriageState(0, 0);
  state = { ...state, queue: makeAssets(4, 'w', 'whatsapp-docs') };

  // Keep first photo -> undo available
  state = swipeTopPhoto(state, 'keep', 'whatsapp-docs');
  assert.equal(state.lastKeptAsset?.id, 'w-1');
  assert.equal(state.totalKeptCount, 1);

  // Undo keep restores w-1
  state = undoLastKeep(state);
  assert.equal(state.queue[0].id, 'w-1');
  assert.equal(state.lastKeptAsset, null);
  assert.equal(state.totalKeptCount, 0);

  // Keep w-1, then left swipe w-2 and w-3 -> both enter Bucket & clear undo
  state = swipeTopPhoto(state, 'keep', 'whatsapp-docs');
  state = swipeTopPhoto(state, 'trash', 'whatsapp-docs');
  state = swipeTopPhoto(state, 'trash', 'whatsapp-docs');

  assert.equal(state.bucket.length, 2);
  assert.deepEqual(
    state.bucket.map((b) => b.asset.id),
    ['w-2', 'w-3'],
  );
  assert.equal(state.lastKeptAsset, null);
  assert.equal(undoLastKeep(state), state);
  assert.equal(state.totalTrashedCount, 0); // not yet sent to Android Recycle Bin
  assert.equal(countBucketForScope(state.bucket, 'whatsapp-docs'), 2);
  assert.equal(countBucketForScope(state.bucket, 'all'), 2);

  // Batch commit sends to Recycle Bin
  state = commitBucketTrash(state, ['w-2', 'w-3']);
  assert.equal(state.bucket.length, 0);
  assert.equal(state.totalTrashedCount, 2);
});

test('per-folder kept clearing lets user re-review remaining items without affecting other folders', () => {
  let keptMap = {};
  keptMap = mergeKeptForFolder(keptMap, 'whatsapp-docs', ['w-4', 'w-5', 'w-6', 'w-7']);
  keptMap = mergeKeptForFolder(keptMap, 'camera', ['c-1', 'c-2']);
  keptMap[LEGACY_KEPT_FOLDER_KEY] = ['old-1'];
  assert.equal(countAllKeptIds(keptMap), 7);

  // Bucket item still excluded even after clearing folder kept history
  const bucket = [{ asset: makeAssets(1, 'w', 'whatsapp-docs')[0], scopeId: 'whatsapp-docs' }];
  const excludedBefore = getExcludedIdsForScope(keptMap, 'whatsapp-docs', [], bucket);
  assert.equal(excludedBefore.has('w-4'), true);
  assert.equal(excludedBefore.has('w-1'), true);
  assert.equal(excludedBefore.has('old-1'), true);

  // Clearing whatsapp-docs (e.g. unmarking Done or tapping Review Again) restores w-4..w-7 + legacy, leaves camera intact
  keptMap = clearKeptForFolder(keptMap, 'whatsapp-docs');
  assert.deepEqual(keptMap.camera, ['c-1', 'c-2']);
  assert.equal(keptMap['whatsapp-docs'], undefined);

  const excludedAfter = getExcludedIdsForScope(keptMap, 'whatsapp-docs', [], bucket);
  assert.equal(excludedAfter.has('w-4'), false);
  assert.equal(excludedAfter.has('w-1'), true); // still in Bucket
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

test('folder counters never show 1/1 when empty and durations format cleanly', () => {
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
  const fresh = [
    { id: 'all', title: 'All Media', count: 3, photoCount: 3, videoCount: 0 },
    { id: 'camera', title: 'Camera', count: 3, photoCount: 3, videoCount: 0 },
  ];

  const merged = mergeScopesPreservingZero(prev, fresh, 'screenshots');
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

test('rescueFromBucket and clearBucket safely restore items out of Trash Bucket without trashing', () => {
  let state = createInitialTriageState(0, 5);
  const camAssets = makeAssets(3, 'c', 'camera');
  const scrAssets = makeAssets(2, 's', 'screenshots');
  state = { ...state, queue: camAssets };

  // Trash c-1 and c-2 into bucket, plus an existing screenshots entry in bucket
  state = swipeTopPhoto(state, 'trash', 'camera');
  state = swipeTopPhoto(state, 'trash', 'camera');
  state = {
    ...state,
    bucket: [...state.bucket, { asset: scrAssets[0], scopeId: 'screenshots' }],
  };

  assert.equal(state.bucket.length, 3);
  assert.equal(state.folderTrashedCount, 2);
  assert.equal(state.folderReviewedCount, 2);

  // Rescue c-1 while viewing camera -> restored to front of camera queue
  state = rescueFromBucket(state, 'c-1', 'camera');
  assert.equal(state.bucket.length, 2);
  assert.equal(state.queue[0].id, 'c-1');
  assert.equal(state.folderTrashedCount, 1);
  assert.equal(state.folderReviewedCount, 1);
  assert.equal(state.totalTrashedCount, 5);

  // Rescuing screenshots item while viewing camera removes from bucket without injecting into camera queue
  state = rescueFromBucket(state, 's-1', 'camera');
  assert.equal(state.bucket.length, 1);
  assert.equal(state.queue.some((a) => a.id === 's-1'), false);

  // Clear remaining bucket restores c-2 to camera queue
  state = clearBucket(state, 'camera');
  assert.equal(state.bucket.length, 0);
  assert.equal(state.queue[0].id, 'c-2');
  assert.equal(state.totalTrashedCount, 5);
});

test('removeKeptIdForFolder reverts flushed keep IDs cleanly on Undo Keep', () => {
  let kept = mergeKeptForFolder({}, 'camera', ['c-1', 'c-2']);
  kept[LEGACY_KEPT_FOLDER_KEY] = ['c-2', 'old-1'];

  // Removing c-2 drops it from both folder key and legacy key while keeping c-1 and old-1
  const updated = removeKeptIdForFolder(kept, 'camera', 'c-2');
  assert.deepEqual(updated.camera, ['c-1']);
  assert.deepEqual(updated[LEGACY_KEPT_FOLDER_KEY], ['old-1']);

  // Removing last ID deletes the folder entry cleanly
  const cleared = removeKeptIdForFolder(updated, 'camera', 'c-1');
  assert.equal(cleared.camera, undefined);
  assert.equal(removeKeptIdForFolder(cleared, 'camera', 'missing'), cleared);
});

test('partial commitBucketTrash removes trashed and missing IDs while preserving remaining bucket items', () => {
  const assets = makeAssets(4, 'p', 'camera');
  let state = createInitialTriageState(0, 10, [
    { asset: assets[0], scopeId: 'camera' },
    { asset: assets[1], scopeId: 'camera' },
    { asset: assets[2], scopeId: 'camera' },
    { asset: assets[3], scopeId: 'camera' },
  ]);

  // p-1 moved to Recycle Bin, p-2 already deleted externally, p-3 & p-4 remain after chunk cancel
  state = commitBucketTrash(state, ['p-1'], ['p-2']);
  assert.deepEqual(
    state.bucket.map((b) => b.asset.id),
    ['p-3', 'p-4'],
  );
  assert.equal(state.totalTrashedCount, 11);
});

test('chunkArray splits large bucket arrays cleanly without drops or duplicates', () => {
  assert.deepEqual(chunkArray([], 400), []);
  assert.deepEqual(chunkArray([1, 2, 3], 0), []);
  const items = Array.from({ length: 1005 }, (_, i) => i);
  const chunks = chunkArray(items, 400);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 400);
  assert.equal(chunks[1].length, 400);
  assert.equal(chunks[2].length, 205);
  assert.deepEqual(chunks.flat(), items);
});
