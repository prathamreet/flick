import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import {
  appendUniqueAssets,
  commitSessionReview,
  createInitialTriageState,
  swipeTopPhoto,
  undoLastSwipe,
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
    };
  });
}

test('performance: 10,000-photo triage across 200 batches with pagination and undo stays fast and bounded', () => {
  const TOTAL_PHOTOS = 10000;
  const BATCH_SIZE = 50;
  const PAGE_SIZE = 60;

  const archivedKept = new Set();
  let state = createInitialTriageState(0, 0, BATCH_SIZE);
  let cursor = 0;

  const startMs = performance.now();

  while (cursor < TOTAL_PHOTOS || state.queue.length > 0) {
    if (state.queue.length < 20 && cursor < TOTAL_PHOTOS) {
      const page = makeBatch(cursor, Math.min(PAGE_SIZE, TOTAL_PHOTOS - cursor));
      cursor += page.length;
      state = {
        ...state,
        queue: appendUniqueAssets(state.queue, page, archivedKept),
      };
    }

    // Swipe through a 50-photo batch with periodic undos
    for (let i = 0; i < BATCH_SIZE && state.queue.length > 0; i++) {
      const action = i % 3 === 0 ? 'delete' : 'keep';
      state = swipeTopPhoto(state, action);
      if (i % 10 === 5) {
        state = undoLastSwipe(state);
        state = swipeTopPhoto(state, action);
      }
    }

    const deletedIds = state.markedForDelete.map((a) => a.id);
    const committed = commitSessionReview(state, deletedIds);
    for (const id of committed.newlyArchivedKeptIds) {
      archivedKept.add(id);
    }
    state = committed.state;
  }

  const elapsedMs = performance.now() - startMs;
  const totalProcessed = state.totalKeptCount + state.totalDeletedCount;

  assert.equal(totalProcessed, TOTAL_PHOTOS);
  assert.equal(archivedKept.size, state.totalKeptCount);
  assert.equal(state.queue.length, 0);
  // 10,000 swipes + 1,000 undos + 200 batch commits should easily run in under 250ms
  assert.ok(
    elapsedMs < 250,
    `Expected 10k triage simulation < 250ms, took ${elapsedMs.toFixed(2)}ms`,
  );

  // Check serialized persistence payload footprint for ~6,600 kept IDs
  const payload = JSON.stringify({
    keptIds: Array.from(archivedKept),
    totalKeptCount: state.totalKeptCount,
    totalDeletedCount: state.totalDeletedCount,
    batchSize: 50,
    sortOrder: 'newest',
    themePreference: 'system',
  });
  const payloadKB = Buffer.byteLength(payload, 'utf8') / 1024;
  assert.ok(
    payloadKB < 200,
    `Expected persisted 10k progress JSON < 200KB, got ${payloadKB.toFixed(1)}KB`,
  );
  console.log(
    `10k triage perf: ${elapsedMs.toFixed(2)}ms total (${(elapsedMs / TOTAL_PHOTOS).toFixed(4)}ms/photo), persistence payload ${payloadKB.toFixed(1)}KB`,
  );
});
