import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';
import {
  BatchTrashResult,
  browseFolderAsync,
  canManageMedia,
  getFolderMediaAsync,
  getMediaFoldersAsync,
  isFlickTrashAvailable,
  moveBatchToTrashAsync,
  openManageMediaSettings,
  openMediaExternally,
} from '../modules/flick-trash';
import { ThemePreference } from './theme';
import {
  BucketEntry,
  KeptByFolderMap,
  LEGACY_KEPT_FOLDER_KEY,
  MediaFilter,
  PhotoAsset,
  ScopeOption,
  SortOrder,
  chunkArray,
} from './triageEngine';

const LEGACY_STORAGE_KEY = 'flick_triage_progress_v1';
const LEGACY_ARCHIVED_STORAGE_KEY = 'flick_archived_kept_v1';
const META_STORAGE_KEY = 'flick_meta_v2';
const KEPT_BY_FOLDER_KEY = 'flick_kept_by_folder_v2';
const BUCKET_CHUNK_PREFIX = 'flick_bucket_v1_';
const BUCKET_CHUNK_SIZE = 400;
const MAX_BUCKET_CHUNKS = 200;
const FETCH_PAGE_SIZE = 200;

let lastSavedBucketEntries: readonly BucketEntry[] | null = null;
let lastSavedBucketChunkCount = 0;

export type PageCursor =
  | { kind: 'native'; lastDateSec: number; lastId: number }
  | { kind: 'legacy'; after?: string };

export interface SessionMeta {
  bucketEntries: BucketEntry[];
  bucketChunkCount?: number;
  doneFolderIds: string[];
  customFolders?: ScopeOption[];
  totalKeptCount: number;
  totalTrashedCount: number;
  sortOrder: SortOrder;
  mediaFilter: MediaFilter;
  themePreference: ThemePreference;
}

export interface PersistedProgress extends SessionMeta {
  customFolders: ScopeOption[];
  keptByFolder: KeptByFolderMap;
}

const DEFAULT_META: SessionMeta = {
  bucketEntries: [],
  doneFolderIds: [],
  customFolders: [],
  totalKeptCount: 0,
  totalTrashedCount: 0,
  sortOrder: 'newest',
  mediaFilter: 'all',
  themePreference: 'system',
};

function sanitizeBucketEntries(raw: unknown): BucketEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: BucketEntry[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i] as Partial<BucketEntry>;
    if (
      entry &&
      typeof entry.scopeId === 'string' &&
      entry.asset &&
      typeof entry.asset.id === 'string' &&
      !seenIds.has(entry.asset.id)
    ) {
      seenIds.add(entry.asset.id);
      valid.push({ asset: entry.asset, scopeId: entry.scopeId });
    }
  }
  return valid;
}

function sanitizeCustomFolders(raw: unknown): ScopeOption[] {
  if (!Array.isArray(raw)) return [];
  const valid: ScopeOption[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Partial<ScopeOption>;
    if (
      item &&
      typeof item.id === 'string' &&
      item.id.startsWith('tree:') &&
      typeof item.title === 'string' &&
      !seenIds.has(item.id)
    ) {
      seenIds.add(item.id);
      valid.push({
        id: item.id,
        title: item.title,
        count: typeof item.count === 'number' && item.count >= 0 ? item.count : 0,
        relativePath: typeof item.relativePath === 'string' ? item.relativePath : undefined,
        photoCount: typeof item.photoCount === 'number' ? item.photoCount : undefined,
        videoCount: typeof item.videoCount === 'number' ? item.videoCount : undefined,
      });
    }
  }
  return valid;
}

async function loadShardedBucketEntries(chunkCount: number): Promise<BucketEntry[]> {
  const safeCount = Math.min(Math.max(0, Math.floor(chunkCount)), MAX_BUCKET_CHUNKS);
  if (safeCount === 0) return [];
  const keys = Array.from({ length: safeCount }, (_, idx) => `${BUCKET_CHUNK_PREFIX}${idx}`);
  try {
    const rows = await AsyncStorage.multiGet(keys);
    const collected: unknown[] = [];
    for (let i = 0; i < rows.length; i++) {
      const raw = rows[i][1];
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          for (let j = 0; j < parsed.length; j++) {
            collected.push(parsed[j]);
          }
        }
      } catch {
        // Isolate malformed bucket chunks so remaining items recover cleanly
      }
    }
    return sanitizeBucketEntries(collected);
  } catch {
    return [];
  }
}

export async function loadProgress(): Promise<PersistedProgress> {
  let metaV2Raw: readonly [string, string | null] = [META_STORAGE_KEY, null];
  let keptMapRaw: readonly [string, string | null] = [KEPT_BY_FOLDER_KEY, null];
  let metaV1Raw: readonly [string, string | null] = ['flick_meta_v1', null];
  let archivedV1Raw: readonly [string, string | null] = [LEGACY_ARCHIVED_STORAGE_KEY, null];
  let legacyRaw: readonly [string, string | null] = [LEGACY_STORAGE_KEY, null];

  try {
    [metaV2Raw, keptMapRaw, metaV1Raw, archivedV1Raw, legacyRaw] =
      await AsyncStorage.multiGet([
        META_STORAGE_KEY,
        KEPT_BY_FOLDER_KEY,
        'flick_meta_v1',
        LEGACY_ARCHIVED_STORAGE_KEY,
        LEGACY_STORAGE_KEY,
      ]);
  } catch {
    return { ...DEFAULT_META, customFolders: [], keptByFolder: {} };
  }

  let keptByFolder: KeptByFolderMap = {};
  try {
    if (keptMapRaw[1]) {
      const parsed = JSON.parse(keptMapRaw[1]) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (Array.isArray(v)) {
            keptByFolder[k] = v.filter((id): id is string => typeof id === 'string');
          }
        }
      }
    } else if (archivedV1Raw[1]) {
      const parsedArchived = JSON.parse(archivedV1Raw[1]) as unknown;
      if (Array.isArray(parsedArchived) && parsedArchived.length > 0) {
        keptByFolder = {
          [LEGACY_KEPT_FOLDER_KEY]: parsedArchived.filter(
            (id): id is string => typeof id === 'string',
          ),
        };
      }
    }
  } catch {
    keptByFolder = {};
  }

  try {
    const activeMetaStr = metaV2Raw[1] || metaV1Raw[1];
    if (activeMetaStr) {
      const parsedMeta = JSON.parse(activeMetaStr) as Partial<
        SessionMeta & {
          totalDeletedCount?: number;
          sessionKeptIds?: string[];
        }
      >;
      if (
        Array.isArray(parsedMeta.sessionKeptIds) &&
        parsedMeta.sessionKeptIds.length > 0
      ) {
        const existingLegacy = new Set(keptByFolder[LEGACY_KEPT_FOLDER_KEY] ?? []);
        for (const id of parsedMeta.sessionKeptIds) {
          if (typeof id === 'string') existingLegacy.add(id);
        }
        keptByFolder[LEGACY_KEPT_FOLDER_KEY] = Array.from(existingLegacy);
      }
      const chunkCount =
        typeof parsedMeta.bucketChunkCount === 'number' &&
        Number.isFinite(parsedMeta.bucketChunkCount)
          ? Math.min(Math.max(0, Math.floor(parsedMeta.bucketChunkCount)), MAX_BUCKET_CHUNKS)
          : 0;
      const shardedEntries = chunkCount > 0 ? await loadShardedBucketEntries(chunkCount) : [];
      const inlineEntries = sanitizeBucketEntries(parsedMeta.bucketEntries);
      const mergedBucket =
        inlineEntries.length === 0
          ? shardedEntries
          : shardedEntries.length === 0
            ? inlineEntries
            : sanitizeBucketEntries([...shardedEntries, ...inlineEntries]);
      lastSavedBucketChunkCount = chunkCount;
      lastSavedBucketEntries = inlineEntries.length === 0 ? mergedBucket : null;

      const pref = parsedMeta.themePreference;
      const mf = parsedMeta.mediaFilter;
      return {
        keptByFolder,
        bucketEntries: mergedBucket,
        doneFolderIds: Array.isArray(parsedMeta.doneFolderIds)
          ? parsedMeta.doneFolderIds.filter((id): id is string => typeof id === 'string')
          : [],
        customFolders: sanitizeCustomFolders(parsedMeta.customFolders),
        totalKeptCount:
          typeof parsedMeta.totalKeptCount === 'number'
            ? parsedMeta.totalKeptCount
            : 0,
        totalTrashedCount:
          typeof parsedMeta.totalTrashedCount === 'number'
            ? parsedMeta.totalTrashedCount
            : typeof parsedMeta.totalDeletedCount === 'number'
              ? parsedMeta.totalDeletedCount
              : 0,
        sortOrder: parsedMeta.sortOrder === 'oldest' ? 'oldest' : 'newest',
        mediaFilter: mf === 'photo' || mf === 'video' ? mf : 'all',
        themePreference: pref === 'dark' || pref === 'light' ? pref : 'system',
      };
    }

    if (!legacyRaw[1]) return { ...DEFAULT_META, customFolders: [], keptByFolder };
    const legacy = JSON.parse(legacyRaw[1]) as Partial<
      SessionMeta & { keptIds?: string[]; totalDeletedCount?: number }
    >;
    if (Array.isArray(legacy.keptIds) && legacy.keptIds.length > 0) {
      keptByFolder[LEGACY_KEPT_FOLDER_KEY] = legacy.keptIds.filter(
        (id): id is string => typeof id === 'string',
      );
    }
    const pref = legacy.themePreference;
    return {
      keptByFolder,
      bucketEntries: [],
      doneFolderIds: [],
      customFolders: [],
      totalKeptCount:
        typeof legacy.totalKeptCount === 'number' ? legacy.totalKeptCount : 0,
      totalTrashedCount:
        typeof legacy.totalTrashedCount === 'number'
          ? legacy.totalTrashedCount
          : typeof legacy.totalDeletedCount === 'number'
            ? legacy.totalDeletedCount
            : 0,
      sortOrder: legacy.sortOrder === 'oldest' ? 'oldest' : 'newest',
      mediaFilter: 'all',
      themePreference: pref === 'dark' || pref === 'light' ? pref : 'system',
    };
  } catch {
    return { ...DEFAULT_META, customFolders: [], keptByFolder };
  }
}

export async function saveSessionMeta(meta: SessionMeta): Promise<void> {
  try {
    const chunks = chunkArray(meta.bucketEntries, BUCKET_CHUNK_SIZE);
    const prevChunkCount = lastSavedBucketChunkCount;
    const bucketChanged =
      meta.bucketEntries !== lastSavedBucketEntries || chunks.length !== prevChunkCount;

    if (bucketChanged && chunks.length > 0) {
      const pairs: [string, string][] = chunks.map((chunk, idx) => [
        `${BUCKET_CHUNK_PREFIX}${idx}`,
        JSON.stringify(chunk),
      ]);
      await AsyncStorage.multiSet(pairs);
    }

    const compactMeta: SessionMeta = {
      ...meta,
      bucketEntries: [],
      bucketChunkCount: chunks.length,
    };
    await AsyncStorage.setItem(META_STORAGE_KEY, JSON.stringify(compactMeta));

    if (prevChunkCount > chunks.length) {
      const staleKeys: string[] = [];
      for (let i = chunks.length; i < prevChunkCount; i++) {
        staleKeys.push(`${BUCKET_CHUNK_PREFIX}${i}`);
      }
      if (staleKeys.length > 0) {
        await AsyncStorage.multiRemove(staleKeys);
      }
    }

    lastSavedBucketEntries = meta.bucketEntries;
    lastSavedBucketChunkCount = chunks.length;
  } catch {
    // Non-fatal
  }
}

export async function saveKeptByFolder(keptByFolder: KeptByFolderMap): Promise<void> {
  try {
    await AsyncStorage.setItem(KEPT_BY_FOLDER_KEY, JSON.stringify(keptByFolder));
  } catch {
    // Non-fatal
  }
}

export interface GalleryPermissionInfo {
  status: 'granted' | 'denied' | 'blocked' | 'web';
  accessPrivileges: 'all' | 'limited' | 'none';
}

function toPermissionInfo(
  resp: MediaLibrary.PermissionResponse,
): GalleryPermissionInfo {
  if (resp.granted) {
    return {
      status: 'granted',
      accessPrivileges: resp.accessPrivileges ?? 'all',
    };
  }
  return {
    status: resp.canAskAgain ? 'denied' : 'blocked',
    accessPrivileges: 'none',
  };
}

export async function getGalleryPermissionStatus(): Promise<GalleryPermissionInfo> {
  if (Platform.OS === 'web') {
    return { status: 'web', accessPrivileges: 'all' };
  }
  const existing = await MediaLibrary.getPermissionsAsync(false, ['photo', 'video']);
  return toPermissionInfo(existing);
}

export async function requestGalleryPermission(): Promise<GalleryPermissionInfo> {
  if (Platform.OS === 'web') {
    return { status: 'web', accessPrivileges: 'all' };
  }
  const existing = await MediaLibrary.getPermissionsAsync(false, ['photo', 'video']);
  if (existing.granted) return toPermissionInfo(existing);
  if (!existing.canAskAgain) return { status: 'blocked', accessPrivileges: 'none' };
  const asked = await MediaLibrary.requestPermissionsAsync(false, ['photo', 'video']);
  return toPermissionInfo(asked);
}

export async function openLimitedMediaPicker(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    await MediaLibrary.presentPermissionsPickerAsync(['photo', 'video']);
    return true;
  } catch {
    return false;
  }
}

export async function refreshCustomFolderCounts(
  folders: ScopeOption[],
  mediaFilter: MediaFilter,
): Promise<ScopeOption[]> {
  if (Platform.OS !== 'android' || !isFlickTrashAvailable || folders.length === 0) {
    return folders;
  }
  return Promise.all(
    folders.map(async (folder) => {
      try {
        const res = await getFolderMediaAsync(
          folder.id,
          'newest',
          mediaFilter,
          1,
          -1,
          -1,
        );
        return {
          ...folder,
          count: res.totalCount,
          photoCount: undefined,
          videoCount: undefined,
        };
      } catch {
        return folder;
      }
    }),
  );
}

export async function loadScopes(
  mediaFilter: MediaFilter,
  demoExcludedIds?: ReadonlySet<string>,
): Promise<ScopeOption[]> {
  if (Platform.OS === 'web') {
    return getDemoScopes(mediaFilter, demoExcludedIds);
  }

  if (Platform.OS === 'android' && isFlickTrashAvailable) {
    const folders = await getMediaFoldersAsync(mediaFilter);
    let totalPhotos = 0;
    let totalVideos = 0;
    for (let i = 0; i < folders.length; i++) {
      totalPhotos += folders[i].photoCount;
      totalVideos += folders[i].videoCount;
    }
    const totalCount = totalPhotos + totalVideos;
    return [
      {
        id: 'all',
        title: 'All Media',
        relativePath: 'All device photos & videos',
        photoCount: totalPhotos,
        videoCount: totalVideos,
        count: totalCount,
      },
      ...folders,
    ];
  }

  const mediaTypes =
    mediaFilter === 'photo'
      ? [MediaLibrary.MediaType.photo]
      : mediaFilter === 'video'
        ? [MediaLibrary.MediaType.video]
        : [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video];

  const allPage = await MediaLibrary.getAssetsAsync({
    mediaType: mediaTypes,
    first: 1,
  });

  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
  const nonEmpty = albums
    .filter((a) => a.assetCount > 0)
    .sort((a, b) => b.assetCount - a.assetCount);

  const scopes: ScopeOption[] = [
    { id: 'all', title: 'All Media', count: allPage.totalCount },
  ];

  for (const album of nonEmpty) {
    const lower = album.title.toLowerCase();
    if (lower === 'all photos' || lower === 'recents') continue;
    scopes.push({
      id: album.id,
      title: album.title,
      count: album.assetCount,
    });
  }

  return scopes;
}

export async function pickDeviceFolder(
  mediaFilter: MediaFilter,
): Promise<ScopeOption | null> {
  if (Platform.OS !== 'android' || !isFlickTrashAvailable) return null;
  return browseFolderAsync(mediaFilter);
}

export interface PageFetchResult {
  assets: PhotoAsset[];
  cursor?: PageCursor;
  hasNextPage: boolean;
  totalCount: number;
  unskippedTotalCount: number;
  scannedSkippedCount: number;
}

export async function fetchUntriagedPage(params: {
  scopeId: string;
  sortOrder: SortOrder;
  mediaFilter: MediaFilter;
  cursor?: PageCursor;
  targetCount?: number;
  skipIds: ReadonlySet<string>;
  shouldCancel?: () => boolean;
}): Promise<PageFetchResult> {
  const {
    scopeId,
    sortOrder,
    mediaFilter,
    skipIds,
    targetCount = 60,
    shouldCancel,
  } = params;

  if (Platform.OS === 'android' && isFlickTrashAvailable) {
    let lastDateSec =
      params.cursor?.kind === 'native' ? params.cursor.lastDateSec : -1;
    let lastId = params.cursor?.kind === 'native' ? params.cursor.lastId : -1;
    let hasNextPage = true;
    let initialTotal = 0;
    let scannedSkippedCount = 0;
    const collected: PhotoAsset[] = [];

    while (collected.length < targetCount && hasNextPage) {
      if (shouldCancel?.()) break;
      const page = await getFolderMediaAsync(
        scopeId,
        sortOrder,
        mediaFilter,
        FETCH_PAGE_SIZE,
        lastDateSec,
        lastId,
      );
      if (shouldCancel?.()) break;
      if (initialTotal === 0) {
        initialTotal = page.totalCount;
      }

      for (const item of page.assets) {
        if (!skipIds.has(item.id)) {
          collected.push(item);
        } else {
          scannedSkippedCount++;
        }
      }

      hasNextPage = page.hasNextPage;
      lastDateSec = page.lastDateSec;
      lastId = page.lastId;
      if (page.assets.length === 0) break;
    }

    return {
      assets: collected,
      cursor: { kind: 'native', lastDateSec, lastId },
      hasNextPage,
      totalCount: Math.max(collected.length, initialTotal - scannedSkippedCount),
      unskippedTotalCount: initialTotal,
      scannedSkippedCount,
    };
  }

  const mediaTypes =
    mediaFilter === 'photo'
      ? [MediaLibrary.MediaType.photo]
      : mediaFilter === 'video'
        ? [MediaLibrary.MediaType.video]
        : [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video];

  let after = params.cursor?.kind === 'legacy' ? params.cursor.after : undefined;
  let hasNextPage = true;
  let totalCount = 0;
  let scannedSkippedCount = 0;
  const collected: PhotoAsset[] = [];

  while (collected.length < targetCount && hasNextPage) {
    if (shouldCancel?.()) break;
    const res = await MediaLibrary.getAssetsAsync({
      mediaType: mediaTypes,
      first: FETCH_PAGE_SIZE,
      after,
      album: scopeId === 'all' ? undefined : scopeId,
      sortBy: [
        sortOrder === 'newest'
          ? [MediaLibrary.SortBy.creationTime, false]
          : [MediaLibrary.SortBy.creationTime, true],
      ],
    });
    if (shouldCancel?.()) break;

    totalCount = res.totalCount;
    for (const item of res.assets) {
      if (!skipIds.has(item.id)) {
        collected.push({
          id: item.id,
          uri: item.uri,
          filename: item.filename,
          width: item.width,
          height: item.height,
          creationTime: item.creationTime,
          mediaType: item.mediaType === 'video' ? 'video' : 'photo',
          duration: item.duration,
          albumId: item.albumId,
        });
      } else {
        scannedSkippedCount++;
      }
    }

    hasNextPage = res.hasNextPage;
    after = res.endCursor;
    if (res.assets.length === 0) break;
  }

  return {
    assets: collected,
    cursor: { kind: 'legacy', after },
    hasNextPage,
    totalCount: Math.max(collected.length, totalCount - scannedSkippedCount),
    unskippedTotalCount: totalCount,
    scannedSkippedCount,
  };
}

/**
 * Moves a whole Bucket of items strictly to Android Recycle Bin / Trash via
 * batched MediaStore.createTrashRequest. Never permanently deletes.
 */
export async function trashAssetBatch(
  assetIds: string[],
  isDemoMode: boolean,
): Promise<BatchTrashResult> {
  if (assetIds.length === 0) {
    return { status: 'trashed', trashedIds: [], notFoundIds: [] };
  }
  if (isDemoMode || Platform.OS === 'web') {
    return { status: 'trashed', trashedIds: assetIds, notFoundIds: [] };
  }
  return moveBatchToTrashAsync(assetIds);
}

export { canManageMedia, openManageMediaSettings, openMediaExternally };

const DEMO_FRAMES: PhotoAsset[] = [
  { id: 'demo-01', uri: require('../assets/demo/frame-01.jpg'), filename: 'IMG_8842.JPG', width: 720, height: 960, creationTime: 1794643200000, mediaType: 'photo', albumId: 'camera' },
  { id: 'demo-02', uri: require('../assets/demo/frame-02.jpg'), filename: 'VID_8841.MP4', width: 1080, height: 1920, creationTime: 1794556800000, mediaType: 'video', duration: 18, albumId: 'camera' },
  { id: 'demo-03', uri: require('../assets/demo/frame-03.jpg'), filename: 'IMG_8839_BURST.JPG', width: 720, height: 960, creationTime: 1794470400000, mediaType: 'photo', albumId: 'camera' },
  { id: 'demo-04', uri: require('../assets/demo/frame-04.jpg'), filename: 'Screenshot_20261110.png', width: 720, height: 1280, creationTime: 1794297600000, mediaType: 'photo', albumId: 'screenshots' },
  { id: 'demo-05', uri: require('../assets/demo/frame-05.jpg'), filename: 'IMG_8814.JPG', width: 960, height: 720, creationTime: 1794211200000, mediaType: 'photo', albumId: 'camera' },
  { id: 'demo-06', uri: require('../assets/demo/frame-06.jpg'), filename: 'ScreenRecording_06.MP4', width: 1080, height: 2400, creationTime: 1794124800000, mediaType: 'video', duration: 42, albumId: 'screenshots' },
  { id: 'demo-07', uri: require('../assets/demo/frame-07.jpg'), filename: 'IMG_8790.JPG', width: 960, height: 720, creationTime: 1794038400000, mediaType: 'photo', albumId: 'whatsapp' },
  { id: 'demo-08', uri: require('../assets/demo/frame-08.jpg'), filename: 'IMG_8774.JPG', width: 720, height: 960, creationTime: 1793952000000, mediaType: 'photo', albumId: 'camera' },
  { id: 'demo-09', uri: require('../assets/demo/frame-09.jpg'), filename: 'Screenshot_20261105.png', width: 720, height: 1280, creationTime: 1793865600000, mediaType: 'photo', albumId: 'screenshots' },
  { id: 'demo-10', uri: require('../assets/demo/frame-10.jpg'), filename: 'VID-20261103-WA0001.MP4', width: 720, height: 1280, creationTime: 1793779200000, mediaType: 'video', duration: 11, albumId: 'whatsapp' },
  { id: 'demo-11', uri: require('../assets/demo/frame-11.jpg'), filename: 'IMG_8740.JPG', width: 720, height: 960, creationTime: 1793692800000, mediaType: 'photo', albumId: 'camera' },
  { id: 'demo-12', uri: require('../assets/demo/frame-12.jpg'), filename: 'IMG_8721.JPG', width: 720, height: 960, creationTime: 1793606400000, mediaType: 'photo', albumId: 'whatsapp' },
];

function countByAlbum(items: PhotoAsset[], albumId: string | null) {
  let photoCount = 0;
  let videoCount = 0;
  for (const item of items) {
    if (albumId && item.albumId !== albumId) continue;
    if (item.mediaType === 'video') videoCount++;
    else photoCount++;
  }
  return { photoCount, videoCount, count: photoCount + videoCount };
}

export function getDemoScopes(
  mediaFilter: MediaFilter,
  excludeIds?: ReadonlySet<string>,
): ScopeOption[] {
  const filtered = DEMO_FRAMES.filter((f) => {
    if (excludeIds && excludeIds.has(f.id)) return false;
    return mediaFilter === 'all' ? true : f.mediaType === mediaFilter;
  });
  const all = countByAlbum(filtered, null);
  const cam = countByAlbum(filtered, 'camera');
  const scr = countByAlbum(filtered, 'screenshots');
  const wa = countByAlbum(filtered, 'whatsapp');

  return [
    {
      id: 'all',
      title: 'All Sample Media',
      relativePath: 'Sample library',
      ...all,
    },
    { id: 'camera', title: 'Camera', relativePath: 'DCIM/Camera', ...cam },
    {
      id: 'screenshots',
      title: 'Screenshots',
      relativePath: 'Pictures/Screenshots',
      ...scr,
    },
    {
      id: 'whatsapp',
      title: 'WhatsApp Media',
      relativePath: 'Android/media/com.whatsapp/Media',
      ...wa,
    },
  ];
}

export function getDemoAssets(
  scopeId: string,
  sortOrder: SortOrder,
  mediaFilter: MediaFilter,
  skipIds: ReadonlySet<string>,
): PhotoAsset[] {
  const filtered = DEMO_FRAMES.filter((item) => {
    if (skipIds.has(item.id)) return false;
    if (mediaFilter !== 'all' && item.mediaType !== mediaFilter) return false;
    if (scopeId !== 'all' && item.albumId !== scopeId) return false;
    return true;
  });
  return sortOrder === 'oldest' ? [...filtered].reverse() : filtered;
}
