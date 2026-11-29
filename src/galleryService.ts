import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';
import {
  browseFolderAsync,
  canManageMedia,
  getFolderMediaAsync,
  getMediaFoldersAsync,
  isFlickTrashAvailable,
  moveToTrashAsync,
  openManageMediaSettings,
  openMediaExternally,
  TrashResult,
} from '../modules/flick-trash';
import { ThemePreference } from './theme';
import {
  MediaFilter,
  PhotoAsset,
  ScopeOption,
  SortOrder,
} from './triageEngine';

const LEGACY_STORAGE_KEY = 'flick_triage_progress_v1';
const META_STORAGE_KEY = 'flick_meta_v1';
const ARCHIVED_STORAGE_KEY = 'flick_archived_kept_v1';
const FETCH_PAGE_SIZE = 200;

export type PageCursor =
  | { kind: 'native'; lastDateSec: number; lastId: number }
  | { kind: 'legacy'; after?: string };

export interface SessionMeta {
  sessionKeptIds: string[];
  doneFolderIds: string[];
  totalKeptCount: number;
  totalTrashedCount: number;
  sortOrder: SortOrder;
  mediaFilter: MediaFilter;
  themePreference: ThemePreference;
}

export interface PersistedProgress extends SessionMeta {
  archivedKeptIds: string[];
}

const DEFAULT_META: SessionMeta = {
  sessionKeptIds: [],
  doneFolderIds: [],
  totalKeptCount: 0,
  totalTrashedCount: 0,
  sortOrder: 'newest',
  mediaFilter: 'all',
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
      const parsedMeta = metaStr
        ? (JSON.parse(metaStr) as Partial<
            SessionMeta & { totalDeletedCount?: number }
          >)
        : {};
      const parsedArchived = archivedStr ? (JSON.parse(archivedStr) as unknown) : [];
      const pref = parsedMeta.themePreference;
      const mf = parsedMeta.mediaFilter;
      return {
        archivedKeptIds: Array.isArray(parsedArchived)
          ? (parsedArchived as string[])
          : [],
        sessionKeptIds: Array.isArray(parsedMeta.sessionKeptIds)
          ? parsedMeta.sessionKeptIds
          : [],
        doneFolderIds: Array.isArray(parsedMeta.doneFolderIds)
          ? parsedMeta.doneFolderIds
          : [],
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

    const legacyRaw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return { ...DEFAULT_META, archivedKeptIds: [] };
    const legacy = JSON.parse(legacyRaw) as Partial<
      SessionMeta & { keptIds?: string[]; totalDeletedCount?: number }
    >;
    const pref = legacy.themePreference;
    return {
      archivedKeptIds: Array.isArray(legacy.keptIds) ? legacy.keptIds : [],
      sessionKeptIds: [],
      doneFolderIds: [],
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
    // Non-fatal
  }
}

export async function requestGalleryPermission(): Promise<
  'granted' | 'denied' | 'blocked' | 'web'
> {
  if (Platform.OS === 'web') return 'web';
  const existing = await MediaLibrary.getPermissionsAsync(false, ['photo', 'video']);
  if (existing.granted) return 'granted';
  if (!existing.canAskAgain) return 'blocked';
  const asked = await MediaLibrary.requestPermissionsAsync(false, ['photo', 'video']);
  if (asked.granted) return 'granted';
  return asked.canAskAgain ? 'denied' : 'blocked';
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
}

export async function fetchUntriagedPage(params: {
  scopeId: string;
  sortOrder: SortOrder;
  mediaFilter: MediaFilter;
  cursor?: PageCursor;
  targetCount?: number;
  skipIds: ReadonlySet<string>;
}): Promise<PageFetchResult> {
  const { scopeId, sortOrder, mediaFilter, skipIds, targetCount = 60 } = params;

  if (Platform.OS === 'android' && isFlickTrashAvailable) {
    let lastDateSec =
      params.cursor?.kind === 'native' ? params.cursor.lastDateSec : -1;
    let lastId = params.cursor?.kind === 'native' ? params.cursor.lastId : -1;
    let hasNextPage = true;
    let initialTotal = 0;
    const collected: PhotoAsset[] = [];

    while (collected.length < targetCount && hasNextPage) {
      const page = await getFolderMediaAsync(
        scopeId,
        sortOrder,
        mediaFilter,
        FETCH_PAGE_SIZE,
        lastDateSec,
        lastId,
      );
      if (initialTotal === 0) {
        initialTotal = page.totalCount;
      }

      for (const item of page.assets) {
        if (!skipIds.has(item.id)) {
          collected.push(item);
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
      totalCount: initialTotal,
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
  const collected: PhotoAsset[] = [];

  while (collected.length < targetCount && hasNextPage) {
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
    totalCount,
  };
}

/**
 * Sends a single item strictly to Android Recycle Bin / Trash via MediaStore.createTrashRequest.
 * Never permanently deletes. On Android < 11 returns 'unsupported'.
 */
export async function trashAsset(
  assetId: string,
  isDemoMode: boolean,
): Promise<TrashResult> {
  if (isDemoMode || Platform.OS === 'web') return 'trashed';
  return moveToTrashAsync(assetId);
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
