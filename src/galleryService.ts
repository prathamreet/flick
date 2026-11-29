import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';
import { ThemePreference } from './theme';
import {
  DEFAULT_BATCH_SIZE,
  PhotoAsset,
  ScopeOption,
  SortOrder,
} from './triageEngine';

const LEGACY_STORAGE_KEY = 'flick_triage_progress_v1';
const META_STORAGE_KEY = 'flick_meta_v1';
const ARCHIVED_STORAGE_KEY = 'flick_archived_kept_v1';
const DELETE_CHUNK_SIZE = 50;
const FETCH_PAGE_SIZE = 250;

export interface SessionMeta {
  sessionKeptIds: string[];
  totalKeptCount: number;
  totalDeletedCount: number;
  batchSize: number;
  sortOrder: SortOrder;
  themePreference: ThemePreference;
}

export interface PersistedProgress extends SessionMeta {
  archivedKeptIds: string[];
}

const DEFAULT_META: SessionMeta = {
  sessionKeptIds: [],
  totalKeptCount: 0,
  totalDeletedCount: 0,
  batchSize: DEFAULT_BATCH_SIZE,
  sortOrder: 'newest',
  themePreference: 'system',
};

export async function loadProgress(): Promise<PersistedProgress> {
  try {
    const [metaRaw, archivedRaw] = await AsyncStorage.multiGet([
      META_STORAGE_KEY,
      ARCHIVED_STORAGE_KEY,
    ]);
    const metaStr = metaRaw[1];
    const archivedStr = archivedRaw[1];

    if (metaStr || archivedStr) {
      const parsedMeta = metaStr ? (JSON.parse(metaStr) as Partial<SessionMeta>) : {};
      const parsedArchived = archivedStr ? (JSON.parse(archivedStr) as unknown) : [];
      const pref = parsedMeta.themePreference;
      return {
        archivedKeptIds: Array.isArray(parsedArchived)
          ? (parsedArchived as string[])
          : [],
        sessionKeptIds: Array.isArray(parsedMeta.sessionKeptIds)
          ? parsedMeta.sessionKeptIds
          : [],
        totalKeptCount:
          typeof parsedMeta.totalKeptCount === 'number'
            ? parsedMeta.totalKeptCount
            : 0,
        totalDeletedCount:
          typeof parsedMeta.totalDeletedCount === 'number'
            ? parsedMeta.totalDeletedCount
            : 0,
        batchSize:
          typeof parsedMeta.batchSize === 'number'
            ? parsedMeta.batchSize
            : DEFAULT_BATCH_SIZE,
        sortOrder: parsedMeta.sortOrder === 'oldest' ? 'oldest' : 'newest',
        themePreference: pref === 'dark' || pref === 'light' ? pref : 'system',
      };
    }

    // Migrate v1 monolithic key if present on an upgraded install.
    const legacyRaw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return { ...DEFAULT_META, archivedKeptIds: [] };
    const legacy = JSON.parse(legacyRaw) as Partial<
      SessionMeta & { keptIds?: string[] }
    >;
    const pref = legacy.themePreference;
    return {
      archivedKeptIds: Array.isArray(legacy.keptIds) ? legacy.keptIds : [],
      sessionKeptIds: [],
      totalKeptCount:
        typeof legacy.totalKeptCount === 'number' ? legacy.totalKeptCount : 0,
      totalDeletedCount:
        typeof legacy.totalDeletedCount === 'number'
          ? legacy.totalDeletedCount
          : 0,
      batchSize:
        typeof legacy.batchSize === 'number'
          ? legacy.batchSize
          : DEFAULT_BATCH_SIZE,
      sortOrder: legacy.sortOrder === 'oldest' ? 'oldest' : 'newest',
      themePreference: pref === 'dark' || pref === 'light' ? pref : 'system',
    };
  } catch {
    return { ...DEFAULT_META, archivedKeptIds: [] };
  }
}

export async function saveSessionMeta(meta: SessionMeta): Promise<void> {
  try {
    await AsyncStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Non-fatal: keep in-memory session flowing even if storage quota is tight.
  }
}

export async function saveArchivedKeptIds(archivedIds: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(ARCHIVED_STORAGE_KEY, JSON.stringify(archivedIds));
  } catch {
    // Non-fatal: keep in-memory session flowing even if storage quota is tight.
  }
}

export async function requestGalleryPermission(): Promise<'granted' | 'denied' | 'web'> {
  if (Platform.OS === 'web') return 'web';
  const existing = await MediaLibrary.getPermissionsAsync(false, ['photo']);
  if (existing.granted) return 'granted';
  const asked = await MediaLibrary.requestPermissionsAsync(false, ['photo']);
  return asked.granted ? 'granted' : 'denied';
}

export async function loadScopes(): Promise<{ scopes: ScopeOption[]; screenshotsAlbumId?: string }> {
  if (Platform.OS === 'web') {
    return { scopes: getDemoScopes() };
  }

  const allPage = await MediaLibrary.getAssetsAsync({
    mediaType: [MediaLibrary.MediaType.photo],
    first: 1,
  });

  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
  const photoAlbums = albums
    .filter((a) => a.assetCount > 0)
    .sort((a, b) => b.assetCount - a.assetCount);

  const screenshots = photoAlbums.find(
    (a) => a.title.toLowerCase() === 'screenshots',
  );

  const scopes: ScopeOption[] = [
    { id: 'all', title: 'All Photos', count: allPage.totalCount },
  ];

  if (screenshots) {
    scopes.push({
      id: screenshots.id,
      title: 'Screenshots',
      count: screenshots.assetCount,
    });
  }

  for (const album of photoAlbums) {
    if (screenshots && album.id === screenshots.id) continue;
    if (album.title.toLowerCase() === 'all photos' || album.title.toLowerCase() === 'recents') {
      continue;
    }
    scopes.push({
      id: album.id,
      title: album.title,
      count: album.assetCount,
    });
  }

  return { scopes, screenshotsAlbumId: screenshots?.id };
}

export interface PageFetchResult {
  assets: PhotoAsset[];
  endCursor?: string;
  hasNextPage: boolean;
  totalCount: number;
}

/**
 * Fetches up to `targetCount` untriaged photos by paging through MediaStore
 * without ever loading a 10,000-photo array into React state at once.
 */
export async function fetchUntriagedPage(params: {
  scopeId: string;
  sortOrder: SortOrder;
  after?: string;
  targetCount?: number;
  skipIds: ReadonlySet<string>;
}): Promise<PageFetchResult> {
  const { scopeId, sortOrder, skipIds, targetCount = 60 } = params;
  let cursor = params.after;
  let hasNextPage = true;
  let totalCount = 0;
  const collected: PhotoAsset[] = [];

  while (collected.length < targetCount && hasNextPage) {
    const res = await MediaLibrary.getAssetsAsync({
      mediaType: [MediaLibrary.MediaType.photo],
      first: FETCH_PAGE_SIZE,
      after: cursor,
      album: scopeId === 'all' ? undefined : scopeId,
      sortBy: [
        sortOrder === 'newest'
          ? [MediaLibrary.SortBy.creationTime, false]
          : [MediaLibrary.SortBy.creationTime, true],
      ],
    });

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
          albumId: item.albumId,
        });
      }
    }

    hasNextPage = res.hasNextPage;
    cursor = res.endCursor;
    if (res.assets.length === 0) break;
  }

  return {
    assets: collected,
    endCursor: cursor,
    hasNextPage,
    totalCount,
  };
}

/**
 * Deletes confirmed assets in safe chunks so Android's MediaStore confirmation
 * sheet handles large batches cleanly without transaction limits.
 */
export async function deleteAssetBatch(
  assetIds: string[],
  isDemoMode: boolean,
): Promise<{ deletedIds: string[]; cancelled: boolean }> {
  if (assetIds.length === 0) return { deletedIds: [], cancelled: false };
  if (isDemoMode || Platform.OS === 'web') {
    return { deletedIds: assetIds, cancelled: false };
  }

  const deletedIds: string[] = [];
  for (let i = 0; i < assetIds.length; i += DELETE_CHUNK_SIZE) {
    const chunk = assetIds.slice(i, i + DELETE_CHUNK_SIZE);
    const ok = await MediaLibrary.deleteAssetsAsync(chunk);
    if (!ok) {
      return { deletedIds, cancelled: deletedIds.length === 0 };
    }
    deletedIds.push(...chunk);
  }
  return { deletedIds, cancelled: false };
}

const DEMO_FRAMES: PhotoAsset[] = [
  { id: 'demo-01', uri: require('../assets/demo/frame-01.jpg'), filename: 'IMG_8842.JPG', width: 720, height: 960, creationTime: 1794643200000, albumId: 'all' },
  { id: 'demo-02', uri: require('../assets/demo/frame-02.jpg'), filename: 'IMG_8841.JPG', width: 960, height: 720, creationTime: 1794556800000, albumId: 'all' },
  { id: 'demo-03', uri: require('../assets/demo/frame-03.jpg'), filename: 'IMG_8839_BURST.JPG', width: 720, height: 960, creationTime: 1794470400000, albumId: 'all' },
  { id: 'demo-04', uri: require('../assets/demo/frame-04.jpg'), filename: 'Screenshot_20261110.png', width: 720, height: 1280, creationTime: 1794297600000, albumId: 'screenshots' },
  { id: 'demo-05', uri: require('../assets/demo/frame-05.jpg'), filename: 'IMG_8814.JPG', width: 960, height: 720, creationTime: 1794211200000, albumId: 'all' },
  { id: 'demo-06', uri: require('../assets/demo/frame-06.jpg'), filename: 'IMG_8803.JPG', width: 720, height: 960, creationTime: 1794124800000, albumId: 'all' },
  { id: 'demo-07', uri: require('../assets/demo/frame-07.jpg'), filename: 'IMG_8790.JPG', width: 960, height: 720, creationTime: 1794038400000, albumId: 'all' },
  { id: 'demo-08', uri: require('../assets/demo/frame-08.jpg'), filename: 'IMG_8774.JPG', width: 720, height: 960, creationTime: 1793952000000, albumId: 'all' },
  { id: 'demo-09', uri: require('../assets/demo/frame-09.jpg'), filename: 'Screenshot_20261105.png', width: 720, height: 1280, creationTime: 1793865600000, albumId: 'screenshots' },
  { id: 'demo-10', uri: require('../assets/demo/frame-10.jpg'), filename: 'IMG_8752.JPG', width: 960, height: 720, creationTime: 1793779200000, albumId: 'all' },
  { id: 'demo-11', uri: require('../assets/demo/frame-11.jpg'), filename: 'IMG_8740.JPG', width: 720, height: 960, creationTime: 1793692800000, albumId: 'all' },
  { id: 'demo-12', uri: require('../assets/demo/frame-12.jpg'), filename: 'IMG_8721.JPG', width: 720, height: 960, creationTime: 1793606400000, albumId: 'all' },
];

export function getDemoScopes(): ScopeOption[] {
  return [
    { id: 'all', title: 'Sample Roll', count: DEMO_FRAMES.length },
    {
      id: 'screenshots',
      title: 'Screenshots',
      count: DEMO_FRAMES.filter((f) => f.albumId === 'screenshots').length,
    },
  ];
}

export function getDemoAssets(
  scopeId: string,
  sortOrder: SortOrder,
  skipIds: ReadonlySet<string>,
): PhotoAsset[] {
  const filtered = DEMO_FRAMES.filter((item) => {
    if (skipIds.has(item.id)) return false;
    if (scopeId === 'screenshots') return item.albumId === 'screenshots';
    return true;
  });
  return sortOrder === 'oldest' ? [...filtered].reverse() : filtered;
}
