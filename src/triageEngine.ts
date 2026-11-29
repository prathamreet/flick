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

export interface TriageState {
  queue: PhotoAsset[];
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
): TriageState {
  return {
    queue: [],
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

export function swipeTopPhoto(state: TriageState, action: TriageAction): TriageState {
  if (state.queue.length === 0) return state;
  const top = state.queue[0];
  const rest = state.queue.slice(1);

  if (action === 'trash') {
    return {
      ...state,
      queue: rest,
      lastKeptAsset: null,
      folderReviewedCount: state.folderReviewedCount + 1,
      folderTrashedCount: state.folderTrashedCount + 1,
      totalTrashedCount: state.totalTrashedCount + 1,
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
 * Trashed items go straight to Android Recycle Bin and must be restored there.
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
 * Restores a card to the deck only if Android's Trash confirmation dialog
 * was cancelled before the item was moved to Recycle Bin.
 */
export function restoreCancelledTrash(
  state: TriageState,
  asset: PhotoAsset,
): TriageState {
  return {
    ...state,
    queue: [asset, ...state.queue],
    folderReviewedCount: Math.max(0, state.folderReviewedCount - 1),
    folderTrashedCount: Math.max(0, state.folderTrashedCount - 1),
    totalTrashedCount: Math.max(0, state.totalTrashedCount - 1),
  };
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
    if (prev.id === activeScopeId || prev.count === 0 || prev.count > 0) {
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

export function formatDimensions(width: number, height: number): string {
  if (!width || !height) return '';
  return `${width}×${height}`;
}
