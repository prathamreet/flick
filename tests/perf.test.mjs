import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import {
  appendUniqueAssets,
  commitBucketTrash,
  createInitialTriageState,
  mergeKeptForFolder,
  swipeTopPhoto,
  undoLastKeep,
} from '../src/triageEngine.ts';

function makeBatch(startIndex, count) {
  return Array.from({ length: count }, (_, i) => {
    const num = startIndex + i;
    return {
      id: `media-${num}`,
      uri: `content://media/external/images/media/${num}`,
      filename: `IMG_${num}.JPG`,
      width: 3000,
      height: 4000,
      creationTime: 1794643200000 - num * 1000,
      mediaType: num % 5 === 0 ? 'video' : 'photo',
      albumId: 'camera',
    };
  });
}

test('performance: 10,000-item Bucket + per-folder kept triage stays fast and bounded', () => {
  const TOTAL_ITEMS = 10000;
  const PAGE_SIZE = 60;

  const skippedIds = new Set();
  let keptByFolder = {};
  let state = createInitialTriageState(0, 0);
  let cursor = 0;

  const startMs = performance.now();

  while (cursor < TOTAL_ITEMS || state.queue.length > 0) {
    if (state.queue.length < 20 && cursor < TOTAL_ITEMS) {
      const page = makeBatch(cursor, Math.min(PAGE_SIZE, TOTAL_ITEMS - cursor));
      cursor += page.length;
      state = {
        ...state,
        queue: appendUniqueAssets(state.queue, page, skippedIds),
      };
    }

    if (state.queue.length === 0) break;

    const i = state.folderReviewedCount;
    const action = i % 3 === 0 ? 'trash' : 'keep';
    state = swipeTopPhoto(state, action, 'camera');

    if (action === 'keep' && i % 10 === 5) {
      state = undoLastKeep(state);
      state = swipeTopPhoto(state, 'keep', 'camera');
    }

    if (state.bucket.length >= 100) {
      const ids = state.bucket.map((b) => b.asset.id);
      for (const id of ids) skippedIds.add(id);
      state = commitBucketTrash(state, ids);
    }

    if (state.sessionKeptIds.length > 100) {
      keptByFolder = mergeKeptForFolder(keptByFolder, 'camera', state.sessionKeptIds);
      for (const id of state.sessionKeptIds) skippedIds.add(id);
      state = { ...state, sessionKeptIds: [] };
    }
  }

  if (state.bucket.length > 0) {
    state = commitBucketTrash(
      state,
      state.bucket.map((b) => b.asset.id),
    );
  }
  keptByFolder = mergeKeptForFolder(keptByFolder, 'camera', state.sessionKeptIds);

  const elapsedMs = performance.now() - startMs;
  const totalProcessed = state.totalKeptCount + state.totalTrashedCount;

  assert.equal(totalProcessed, TOTAL_ITEMS);
  assert.equal(state.queue.length, 0);
  assert.equal(state.bucket.length, 0);
  assert.ok(
    elapsedMs < 250,
    `Expected 10k triage simulation < 250ms, took ${elapsedMs.toFixed(2)}ms`,
  );

  const payload = JSON.stringify({
    bucketEntries: state.bucket,
    totalKeptCount: state.totalKeptCount,
    totalTrashedCount: state.totalTrashedCount,
    keptCount: keptByFolder.camera?.length ?? 0,
    sortOrder: 'newest',
    mediaFilter: 'all',
    themePreference: 'system',
  });
  const payloadKB = Buffer.byteLength(payload, 'utf8') / 1024;
  assert.ok(
    payloadKB < 200,
    `Expected persisted progress JSON < 200KB, got ${payloadKB.toFixed(1)}KB`,
  );
  console.log(
    `10k triage perf: ${elapsedMs.toFixed(2)}ms total (${(elapsedMs / TOTAL_ITEMS).toFixed(4)}ms/item), meta payload ${payloadKB.toFixed(1)}KB`,
  );
});
