export type SortOrder = 'newest' | 'oldest';
export type TriageAction = 'keep' | 'delete';

export interface PhotoAsset {
  id: string;
  uri: string | number;
  filename: string;
  width: number;
  height: number;
  creationTime: number;
  albumId?: string;
}

export interface ScopeOption {
  id: string; // 'all' | 'screenshots' | album id
  title: string;
  count: number;
}

export interface HistoryEntry {
  asset: PhotoAsset;
  action: TriageAction;
}

export interface TriageState {
  batchSize: number;
  batchNumber: number;
  batchReviewedCount: number;
  queue: PhotoAsset[];
  markedForDelete: PhotoAsset[];
  rescuedIds: string[]; // IDs rescued during review before commit
  sessionKeptIds: string[]; // Kept IDs in current batch only (<= batchSize) for O(1) swipes
  history: HistoryEntry[];
  totalKeptCount: number;
  totalDeletedCount: number;
}

export const DEFAULT_BATCH_SIZE = 50;
export const BATCH_SIZE_OPTIONS = [25, 50, 100] as const;

export function createInitialTriageState(
  totalKeptCount = 0,
  totalDeletedCount = 0,
  batchSize = DEFAULT_BATCH_SIZE,
): TriageState {
  return {
    batchSize,
    batchNumber: 1,
    batchReviewedCount: 0,
    queue: [],
    markedForDelete: [],
    rescuedIds: [],
    sessionKeptIds: [],
    history: [],
    totalKeptCount,
    totalDeletedCount,
  };
}

export function appendUniqueAssets(
  existingQueue: PhotoAsset[],
  incoming: PhotoAsset[],
  excludedIds: ReadonlySet<string>,
): PhotoAsset[] {
  if (incoming.length === 0) return existingQueue;
  const seen = new Set<string>();
  for (let i = 0; i < existingQueue.length; i++) {
    seen.add(existingQueue[i].id);
  }
  const next = existingQueue.slice();
  for (let i = 0; i < incoming.length; i++) {
    const asset = incoming[i];
    if (seen.has(asset.id) || excludedIds.has(asset.id)) continue;
    seen.add(asset.id);
    next.push(asset);
  }
  return next;
}

export function swipeTopPhoto(state: TriageState, action: TriageAction): TriageState {
  if (state.queue.length === 0) return state;
  const top = state.queue[0];
  const rest = state.queue.slice(1);

  if (action === 'delete') {
    return {
      ...state,
      queue: rest,
      markedForDelete: [...state.markedForDelete, top],
      history: [...state.history, { asset: top, action: 'delete' }],
      batchReviewedCount: state.batchReviewedCount + 1,
    };
  }

  return {
    ...state,
    queue: rest,
    sessionKeptIds: [...state.sessionKeptIds, top.id],
    history: [...state.history, { asset: top, action: 'keep' }],
    batchReviewedCount: state.batchReviewedCount + 1,
    totalKeptCount: state.totalKeptCount + 1,
  };
}

export function undoLastSwipe(state: TriageState): TriageState {
  if (state.history.length === 0) return state;
  const last = state.history[state.history.length - 1];
  const nextHistory = state.history.slice(0, -1);

  if (last.action === 'delete') {
    return {
      ...state,
      queue: [last.asset, ...state.queue],
      markedForDelete: state.markedForDelete.filter((a) => a.id !== last.asset.id),
      rescuedIds: state.rescuedIds.filter((id) => id !== last.asset.id),
      history: nextHistory,
      batchReviewedCount: Math.max(0, state.batchReviewedCount - 1),
    };
  }

  const nextSessionKept =
    state.sessionKeptIds[state.sessionKeptIds.length - 1] === last.asset.id
      ? state.sessionKeptIds.slice(0, -1)
      : state.sessionKeptIds.filter((id) => id !== last.asset.id);

  return {
    ...state,
    queue: [last.asset, ...state.queue],
    sessionKeptIds: nextSessionKept,
    history: nextHistory,
    batchReviewedCount: Math.max(0, state.batchReviewedCount - 1),
    totalKeptCount: Math.max(0, state.totalKeptCount - 1),
  };
}

export function toggleRescueAsset(state: TriageState, assetId: string): TriageState {
  const isRescued = state.rescuedIds.includes(assetId);
  return {
    ...state,
    rescuedIds: isRescued
      ? state.rescuedIds.filter((id) => id !== assetId)
      : [...state.rescuedIds, assetId],
  };
}

export function getPendingDeleteAssets(state: TriageState): PhotoAsset[] {
  if (state.rescuedIds.length === 0) return state.markedForDelete;
  const rescued = new Set(state.rescuedIds);
  return state.markedForDelete.filter((a) => !rescued.has(a.id));
}

export function commitSessionReview(
  state: TriageState,
  deletedIds: string[],
): { state: TriageState; newlyArchivedKeptIds: string[] } {
  const deletedSet = new Set(deletedIds);
  const rescuedSet = new Set(state.rescuedIds);
  const keptFromReview: string[] = [];
  const remainingMarked: PhotoAsset[] = [];

  for (let i = 0; i < state.markedForDelete.length; i++) {
    const asset = state.markedForDelete[i];
    if (deletedSet.has(asset.id)) continue;
    if (rescuedSet.has(asset.id)) {
      keptFromReview.push(asset.id);
    } else {
      remainingMarked.push(asset);
    }
  }

  const newlyArchivedKeptIds =
    keptFromReview.length === 0
      ? state.sessionKeptIds
      : [...state.sessionKeptIds, ...keptFromReview];

  return {
    newlyArchivedKeptIds,
    state: {
      ...state,
      markedForDelete: remainingMarked,
      rescuedIds: [],
      sessionKeptIds: [],
      history: [],
      batchReviewedCount: 0,
      batchNumber: state.batchNumber + 1,
      totalKeptCount: state.totalKeptCount + keptFromReview.length,
      totalDeletedCount: state.totalDeletedCount + deletedIds.length,
    },
  };
}

export function getEffectiveBatchSize(state: TriageState, hasMoreAssets: boolean): number {
  if (hasMoreAssets) return state.batchSize;
  const availableInRoll = state.batchReviewedCount + state.queue.length;
  return Math.max(1, Math.min(state.batchSize, availableInRoll));
}

export function isBatchComplete(state: TriageState, hasMoreAssets: boolean): boolean {
  if (state.batchReviewedCount >= state.batchSize) return true;
  if (state.queue.length === 0 && !hasMoreAssets && state.markedForDelete.length > 0) {
    return true;
  }
  return false;
}

export function formatFrameTag(batchReviewedCount: number): string {
  const frameNum = String(batchReviewedCount + 1).padStart(2, '0');
  return `${frameNum}A`;
}

export function formatFrameCounter(batchReviewedCount: number, batchSize: number): string {
  const current = String(Math.min(batchReviewedCount + 1, batchSize)).padStart(3, '0');
  const total = String(batchSize).padStart(3, '0');
  return `FRAME ${current} / ${total}`;
}

export function formatPhotoDate(timestampMs: number): string {
  if (!timestampMs) return 'Unknown date';
  const d = new Date(timestampMs);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDimensions(width: number, height: number): string {
  if (!width || !height) return '';
  return `${width}×${height}`;
}
