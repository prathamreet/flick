import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import {
  appendUniqueAssets,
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

test('performance: 10,000-photo instant-trash triage with pagination and undo stays fast and bounded', () => {
  const TOTAL_PHOTOS = 10000;
  const PAGE_SIZE = 60;

  const skippedIds = new Set();
  let state = createInitialTriageState(0, 0, 50);
  let cursor = 0;

  const startMs = performance.now();

  while (cursor < TOTAL_PHOTOS || state.queue.length > 0) {
    if (state.queue.length < 20 && cursor < TOTAL_PHOTOS) {
      const page = makeBatch(cursor, Math.min(PAGE_SIZE, TOTAL_PHOTOS - cursor));
      cursor += page.length;
      state = {
        ...state,
        queue: appendUniqueAssets(state.queue, page, skippedIds),
      };
    }

    if (state.queue.length === 0) break;

    // Instant-trash flow: trash 1 in 3, keep the rest, periodic undo
    const i = state.batchReviewedCount;
    const action = i % 3 === 0 ? 'trash' : 'keep';
    state = swipeTopPhoto(state, action);

    if (i % 10 === 5 && state.history.length > 0) {
      state = undoLastSwipe(state);
      state = swipeTopPhoto(state, action);
    }

    // Archive kept IDs when queue runs low to simulate skipIds growth
    if (state.sessionKeptIds.length > 100) {
      for (const id of state.sessionKeptIds) skippedIds.add(id);
      state = { ...state, sessionKeptIds: [] };
    }
  }

  const elapsedMs = performance.now() - startMs;
  const totalProcessed = state.totalKeptCount + state.totalTrashedCount;

  assert.ok(totalProcessed >= TOTAL_PHOTOS * 0.99, `Expected ~${TOTAL_PHOTOS} processed, got ${totalProcessed}`);
  assert.equal(state.queue.length, 0);
  // 10,000 swipes + 1,000 undos should easily run in under 250ms
  assert.ok(
    elapsedMs < 250,
    `Expected 10k triage simulation < 250ms, took ${elapsedMs.toFixed(2)}ms`,
  );

  // Check serialized persistence payload footprint
  const payload = JSON.stringify({
    sessionKeptIds: state.sessionKeptIds,
    totalKeptCount: state.totalKeptCount,
    totalTrashedCount: state.totalTrashedCount,
    batchSize: 50,
    sortOrder: 'newest',
    themePreference: 'system',
  });
  const payloadKB = Buffer.byteLength(payload, 'utf8') / 1024;
  assert.ok(
    payloadKB < 200,
    `Expected persisted progress JSON < 200KB, got ${payloadKB.toFixed(1)}KB`,
  );
  console.log(
    `10k triage perf: ${elapsedMs.toFixed(2)}ms total (${(elapsedMs / TOTAL_PHOTOS).toFixed(4)}ms/photo), persistence payload ${payloadKB.toFixed(1)}KB`,
  );
});
