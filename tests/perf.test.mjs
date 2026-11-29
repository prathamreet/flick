import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import {
  appendUniqueAssets,
  createInitialTriageState,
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
    };
  });
}

test('performance: 10,000-item instant-trash triage with pagination and keep-undo stays fast and bounded', () => {
  const TOTAL_ITEMS = 10000;
  const PAGE_SIZE = 60;

  const skippedIds = new Set();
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
    state = swipeTopPhoto(state, action);

    if (action === 'keep' && i % 10 === 5) {
      state = undoLastKeep(state);
      state = swipeTopPhoto(state, 'keep');
    }

    if (state.sessionKeptIds.length > 100) {
      for (const id of state.sessionKeptIds) skippedIds.add(id);
      state = { ...state, sessionKeptIds: [] };
    }
  }

  const elapsedMs = performance.now() - startMs;
  const totalProcessed = state.totalKeptCount + state.totalTrashedCount;

  assert.equal(totalProcessed, TOTAL_ITEMS);
  assert.equal(state.queue.length, 0);
  assert.ok(
    elapsedMs < 250,
    `Expected 10k triage simulation < 250ms, took ${elapsedMs.toFixed(2)}ms`,
  );

  const payload = JSON.stringify({
    sessionKeptIds: state.sessionKeptIds,
    totalKeptCount: state.totalKeptCount,
    totalTrashedCount: state.totalTrashedCount,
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
    `10k triage perf: ${elapsedMs.toFixed(2)}ms total (${(elapsedMs / TOTAL_ITEMS).toFixed(4)}ms/item), persistence payload ${payloadKB.toFixed(1)}KB`,
  );
});
