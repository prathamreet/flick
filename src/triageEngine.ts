export type SortOrder = 'newest' | 'oldest';
export type MediaFilter = 'all' | 'photo' | 'video';
export type MediaKind = 'photo' | 'video';
export type TriageAction = 'keep' | 'trash';

export interface PhotoAsset {
  id: string;
  uri: string | number;
  filename: string;
  width: number;
  height: number;
  creationTime: number;
  mediaType?: MediaKind;
  duration?: number;
  albumId?: string;
}

export interface ScopeOption {
  id: string; // 'all' | MediaStore bucketId | 'tree:<volume>:<path>'
  title: string;
  count: number;
  relativePath?: string;
  photoCount?: number;
  videoCount?: number;
}

export interface BucketEntry {
  asset: PhotoAsset;
  scopeId: string;
}

export type KeptByFolderMap = Record<string, string[]>;

export const LEGACY_KEPT_FOLDER_KEY = '__legacy__';

export interface TriageState {
  queue: PhotoAsset[];
  bucket: BucketEntry[];
  lastKeptAsset: PhotoAsset | null;
  folderReviewedCount: number;
  folderTrashedCount: number;
  folderKeptCount: number;
  sessionKeptIds: string[];
  totalKeptCount: number;
  totalTrashedCount: number;
}

export function createInitialTriageState(
  totalKeptCount = 0,
  totalTrashedCount = 0,
  initialBucket: BucketEntry[] = [],
): TriageState {
  return {
    queue: [],
    bucket: initialBucket,
    lastKeptAsset: null,
    folderReviewedCount: 0,
    folderTrashedCount: 0,
    folderKeptCount: 0,
    sessionKeptIds: [],
    totalKeptCount,
    totalTrashedCount,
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

export function swipeTopPhoto(
  state: TriageState,
  action: TriageAction,
  scopeId = 'all',
): TriageState {
  if (state.queue.length === 0) return state;
  const top = state.queue[0];
  const rest = state.queue.slice(1);

  if (action === 'trash') {
    const alreadyInBucket = state.bucket.some((b) => b.asset.id === top.id);
    return {
      ...state,
      queue: rest,
      bucket: alreadyInBucket
        ? state.bucket
        : [...state.bucket, { asset: top, scopeId }],
      lastKeptAsset: null,
      folderReviewedCount: state.folderReviewedCount + 1,
      folderTrashedCount: state.folderTrashedCount + 1,
    };
  }

  return {
    ...state,
    queue: rest,
    lastKeptAsset: top,
    sessionKeptIds: [...state.sessionKeptIds, top.id],
    folderReviewedCount: state.folderReviewedCount + 1,
    folderKeptCount: state.folderKeptCount + 1,
    totalKeptCount: state.totalKeptCount + 1,
  };
}

/**
 * Only accidental Keep swipes can be undone inside Flick.
 * Left-swiped items wait in the Trash Bucket to move to Android Recycle Bin
 * (and once moved to Recycle Bin must be restored from the device Recycle Bin).
 */
export function undoLastKeep(state: TriageState): TriageState {
  const asset = state.lastKeptAsset;
  if (!asset) return state;

  const nextSessionKept =
    state.sessionKeptIds[state.sessionKeptIds.length - 1] === asset.id
      ? state.sessionKeptIds.slice(0, -1)
      : state.sessionKeptIds.filter((id) => id !== asset.id);

  return {
    ...state,
    queue: [asset, ...state.queue],
    lastKeptAsset: null,
    sessionKeptIds: nextSessionKept,
    folderReviewedCount: Math.max(0, state.folderReviewedCount - 1),
    folderKeptCount: Math.max(0, state.folderKeptCount - 1),
    totalKeptCount: Math.max(0, state.totalKeptCount - 1),
  };
}

/**
 * Removes items that were successfully moved to Android Recycle Bin (or already
 * gone on disk) from the Trash Bucket and updates lifetime Recycle Bin count.
 */
export function commitBucketTrash(
  state: TriageState,
  trashedIds: string[],
  notFoundIds: string[] = [],
): TriageState {
  if (trashedIds.length === 0 && notFoundIds.length === 0) return state;
  const removedSet = new Set([...trashedIds, ...notFoundIds]);
  return {
    ...state,
    bucket: state.bucket.filter((entry) => !removedSet.has(entry.asset.id)),
    totalTrashedCount: state.totalTrashedCount + trashedIds.length,
  };
}

function matchesScopeEntry(entry: BucketEntry, activeScopeId: string): boolean {
  return (
    activeScopeId === 'all' ||
    entry.scopeId === activeScopeId ||
    entry.asset.albumId === activeScopeId
  );
}

/**
 * Rescues a single item out of the Trash Bucket before sending to Android Recycle Bin.
 * If the rescued item belongs to the currently open folder, restores it to the front
 * of the queue so the user can immediately keep or re-triage it.
 */
export function rescueFromBucket(
  state: TriageState,
  assetId: string,
  activeScopeId = 'all',
): TriageState {
  const target = state.bucket.find((entry) => entry.asset.id === assetId);
  if (!target) return state;

  const nextBucket = state.bucket.filter((entry) => entry.asset.id !== assetId);
  const belongsToCurrentScope = matchesScopeEntry(target, activeScopeId);
  const alreadyQueued = state.queue.some((item) => item.id === assetId);
  const nextQueue =
    belongsToCurrentScope && !alreadyQueued
      ? [target.asset, ...state.queue]
      : state.queue;

  return {
    ...state,
    queue: nextQueue,
    bucket: nextBucket,
    folderTrashedCount: belongsToCurrentScope
      ? Math.max(0, state.folderTrashedCount - 1)
      : state.folderTrashedCount,
    folderReviewedCount: belongsToCurrentScope
      ? Math.max(0, state.folderReviewedCount - 1)
      : state.folderReviewedCount,
  };
}

/**
 * Clears all items out of the Trash Bucket without trashing anything on disk.
 * Any items belonging to the currently active folder are restored to the queue.
 */
export function clearBucket(
  state: TriageState,
  activeScopeId = 'all',
): TriageState {
  if (state.bucket.length === 0) return state;
  const queuedIds = new Set(state.queue.map((item) => item.id));
  const restoredForScope: PhotoAsset[] = [];

  for (let i = 0; i < state.bucket.length; i++) {
    const entry = state.bucket[i];
    if (matchesScopeEntry(entry, activeScopeId) && !queuedIds.has(entry.asset.id)) {
      queuedIds.add(entry.asset.id);
      restoredForScope.push(entry.asset);
    }
  }

  return {
    ...state,
    queue:
      restoredForScope.length > 0
        ? [...restoredForScope, ...state.queue]
        : state.queue,
    bucket: [],
    folderTrashedCount: Math.max(0, state.folderTrashedCount - restoredForScope.length),
    folderReviewedCount: Math.max(0, state.folderReviewedCount - restoredForScope.length),
  };
}

export function removeKeptIdForFolder(
  keptByFolder: KeptByFolderMap,
  folderId: string,
  assetId: string,
): KeptByFolderMap {
  if (!assetId) return keptByFolder;
  const key = folderId || 'all';
  let next: KeptByFolderMap | null = null;

  for (const targetKey of [key, LEGACY_KEPT_FOLDER_KEY]) {
    const list = keptByFolder[targetKey];
    if (!list || !list.includes(assetId)) continue;
    if (!next) next = { ...keptByFolder };
    const filtered = list.filter((id) => id !== assetId);
    if (filtered.length > 0) {
      next[targetKey] = filtered;
    } else {
      delete next[targetKey];
    }
  }

  return next ?? keptByFolder;
}

export function mergeKeptForFolder(
  keptByFolder: KeptByFolderMap,
  folderId: string,
  ids: string[],
): KeptByFolderMap {
  if (ids.length === 0) return keptByFolder;
  const key = folderId || 'all';
  const existing = keptByFolder[key] ?? [];
  const merged = new Set(existing);
  let changed = false;
  for (let i = 0; i < ids.length; i++) {
    if (!merged.has(ids[i])) {
      merged.add(ids[i]);
      changed = true;
    }
  }
  if (!changed) return keptByFolder;
  return {
    ...keptByFolder,
    [key]: Array.from(merged),
  };
}

export function clearKeptForFolder(
  keptByFolder: KeptByFolderMap,
  folderId: string,
): KeptByFolderMap {
  if (!folderId) return keptByFolder;
  const next: KeptByFolderMap = { ...keptByFolder };
  if (folderId === 'all') {
    return {};
  }
  delete next[folderId];
  delete next[LEGACY_KEPT_FOLDER_KEY];
  return next;
}

export function countAllKeptIds(keptByFolder: KeptByFolderMap): number {
  const unique = new Set<string>();
  for (const list of Object.values(keptByFolder)) {
    for (let i = 0; i < list.length; i++) {
      unique.add(list[i]);
    }
  }
  return unique.size;
}

export function getExcludedIdsForScope(
  keptByFolder: KeptByFolderMap,
  scopeId: string,
  sessionKeptIds: string[],
  bucket: BucketEntry[],
  extraIds?: ReadonlySet<string>,
): Set<string> {
  const excluded = new Set<string>();

  if (scopeId === 'all') {
    for (const list of Object.values(keptByFolder)) {
      for (let i = 0; i < list.length; i++) excluded.add(list[i]);
    }
  } else {
    const folderIds = keptByFolder[scopeId];
    if (folderIds) {
      for (let i = 0; i < folderIds.length; i++) excluded.add(folderIds[i]);
    }
    const legacyIds = keptByFolder[LEGACY_KEPT_FOLDER_KEY];
    if (legacyIds) {
      for (let i = 0; i < legacyIds.length; i++) excluded.add(legacyIds[i]);
    }
  }

  for (let i = 0; i < sessionKeptIds.length; i++) {
    excluded.add(sessionKeptIds[i]);
  }
  for (let i = 0; i < bucket.length; i++) {
    excluded.add(bucket[i].asset.id);
  }
  if (extraIds) {
    extraIds.forEach((id) => excluded.add(id));
  }
  return excluded;
}

export function countBucketForScope(bucket: BucketEntry[], scopeId: string): number {
  if (bucket.length === 0) return 0;
  if (scopeId === 'all') return bucket.length;
  let count = 0;
  for (let i = 0; i < bucket.length; i++) {
    const entry = bucket[i];
    if (entry.scopeId === scopeId || entry.asset.albumId === scopeId) {
      count++;
    }
  }
  return count;
}

export function toggleDoneFolderId(
  doneFolderIds: string[],
  folderId: string,
): string[] {
  if (!folderId || folderId === 'all') return doneFolderIds;
  return doneFolderIds.includes(folderId)
    ? doneFolderIds.filter((id) => id !== folderId)
    : [...doneFolderIds, folderId];
}

/**
 * Preserves previously seen folders with 0 remaining items when MediaStore drops
 * empty buckets after all files in a folder are moved to Recycle Bin.
 */
export function mergeScopesPreservingZero(
  previousScopes: ScopeOption[],
  freshScopes: ScopeOption[],
  activeScopeId?: string,
): ScopeOption[] {
  const freshIds = new Set(freshScopes.map((s) => s.id));
  const preservedZero: ScopeOption[] = [];

  for (let i = 0; i < previousScopes.length; i++) {
    const prev = previousScopes[i];
    if (prev.id === 'all' || freshIds.has(prev.id)) continue;
    if (prev.id === activeScopeId || prev.count >= 0) {
      preservedZero.push({
        ...prev,
        count: 0,
        photoCount: 0,
        videoCount: 0,
      });
    }
  }

  return preservedZero.length === 0
    ? freshScopes
    : [...freshScopes, ...preservedZero];
}

export function formatFolderCounter(reviewedCount: number, totalCount: number): string {
  if (totalCount <= 0) return '0 ITEMS';
  const current = Math.min(reviewedCount + 1, totalCount);
  return `${current.toLocaleString()} / ${totalCount.toLocaleString()}`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const totalSec = Math.round(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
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

export function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  if (chunkSize <= 0 || items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export function formatDimensions(width: number, height: number): string {
  if (!width || !height) return '';
  return `${width}×${height}`;
}
