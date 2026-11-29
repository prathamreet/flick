import { requireOptionalNativeModule } from 'expo-modules-core';

export type TrashResult = 'trashed' | 'cancelled' | 'unsupported' | 'not_found';

export interface BatchTrashResult {
  status: 'trashed' | 'partial' | 'cancelled' | 'unsupported';
  trashedIds: string[];
  notFoundIds: string[];
}

export interface NativeMediaFolder {
  id: string;
  title: string;
  relativePath: string;
  photoCount: number;
  videoCount: number;
  count: number;
}

export interface NativeMediaItem {
  id: string;
  uri: string;
  filename: string;
  width: number;
  height: number;
  creationTime: number;
  mediaType: 'photo' | 'video';
  duration: number;
  albumId: string;
}

export interface NativeFolderMediaPage {
  assets: NativeMediaItem[];
  totalCount: number;
  hasNextPage: boolean;
  lastDateSec: number;
  lastId: number;
}

interface FlickTrashNative {
  canManageMedia(): boolean;
  openManageMediaSettings(): Promise<boolean>;
  openMediaAsync(uriString: string, mediaType: string): Promise<boolean>;
  moveToTrashAsync(assetId: string): Promise<TrashResult>;
  moveBatchToTrashAsync(assetIds: string[]): Promise<BatchTrashResult>;
  getMediaFoldersAsync(mediaFilter: string): Promise<NativeMediaFolder[]>;
  browseFolderAsync(mediaFilter: string): Promise<NativeMediaFolder | null>;
  getFolderMediaAsync(
    folderId: string,
    sortOrder: string,
    mediaFilter: string,
    limit: number,
    afterDateSec: number,
    afterId: number,
  ): Promise<NativeFolderMediaPage>;
}

const native = requireOptionalNativeModule<FlickTrashNative>('FlickTrash');

export const isFlickTrashAvailable = Boolean(native);

export function canManageMedia(): boolean {
  return native ? native.canManageMedia() : false;
}

export async function openManageMediaSettings(): Promise<boolean> {
  if (!native) return false;
  return native.openManageMediaSettings();
}

export async function openMediaExternally(
  uriString: string,
  mediaType: 'photo' | 'video',
): Promise<boolean> {
  if (!native) return false;
  return native.openMediaAsync(uriString, mediaType);
}

export async function moveToTrashAsync(assetId: string): Promise<TrashResult> {
  if (!native) return 'unsupported';
  return native.moveToTrashAsync(assetId);
}

export async function moveBatchToTrashAsync(
  assetIds: string[],
): Promise<BatchTrashResult> {
  if (!native) {
    return { status: 'unsupported', trashedIds: [], notFoundIds: [] };
  }
  return native.moveBatchToTrashAsync(assetIds);
}

export async function getMediaFoldersAsync(
  mediaFilter: 'all' | 'photo' | 'video',
): Promise<NativeMediaFolder[]> {
  if (!native) return [];
  return native.getMediaFoldersAsync(mediaFilter);
}

export async function browseFolderAsync(
  mediaFilter: 'all' | 'photo' | 'video',
): Promise<NativeMediaFolder | null> {
  if (!native) return null;
  return native.browseFolderAsync(mediaFilter);
}

export async function getFolderMediaAsync(
  folderId: string,
  sortOrder: 'newest' | 'oldest',
  mediaFilter: 'all' | 'photo' | 'video',
  limit: number,
  afterDateSec = -1,
  afterId = -1,
): Promise<NativeFolderMediaPage> {
  if (!native) {
    return { assets: [], totalCount: 0, hasNextPage: false, lastDateSec: -1, lastId: -1 };
  }
  return native.getFolderMediaAsync(
    folderId,
    sortOrder,
    mediaFilter,
    limit,
    afterDateSec,
    afterId,
  );
}
