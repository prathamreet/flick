import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BucketSheet } from './components/BucketSheet';
import { FolderBrowser } from './components/FolderBrowser';
import { SettingsSheet } from './components/SettingsSheet';
import { SwipeCard, SwipeCardHandle } from './components/SwipeCard';
import {
  canManageMedia,
  fetchUntriagedPage,
  getDemoAssets,
  getDemoScopes,
  getGalleryPermissionStatus,
  loadProgress,
  loadScopes,
  openLimitedMediaPicker,
  openManageMediaSettings,
  openMediaExternally,
  PageCursor,
  pickDeviceFolder,
  refreshCustomFolderCounts,
  requestGalleryPermission,
  saveKeptByFolder,
  saveSessionMeta,
  trashAssetBatch,
} from './galleryService';
import { isFlickTrashAvailable } from '../modules/flick-trash';
import { getPalette, RADII, SPACING, ThemePreference, TOUCH_MIN } from './theme';
import {
  appendUniqueAssets,
  BucketEntry,
  clearBucket,
  clearKeptForFolder,
  commitBucketTrash,
  countAllKeptIds,
  countBucketForScope,
  createInitialTriageState,
  formatFolderCounter,
  getExcludedIdsForScope,
  KeptByFolderMap,
  MediaFilter,
  mergeKeptForFolder,
  mergeScopesPreservingZero,
  PhotoAsset,
  removeKeptIdForFolder,
  rescueFromBucket,
  ScopeOption,
  SortOrder,
  swipeTopPhoto,
  toggleDoneFolderId,
  TriageAction,
  TriageState,
  undoLastKeep,
} from './triageEngine';

function FlickMain() {
  const systemScheme = useColorScheme();
  const [themePreference, setThemePreference] = useState<ThemePreference>('system');
  const palette = getPalette(systemScheme, themePreference);

  const [permissionState, setPermissionState] = useState<
    'loading' | 'granted' | 'denied' | 'blocked' | 'demo'
  >('loading');
  const [accessPrivileges, setAccessPrivileges] = useState<'all' | 'limited' | 'none'>('all');
  const [viewMode, setViewMode] = useState<'folders' | 'deck'>('folders');
  const [scopes, setScopes] = useState<ScopeOption[]>([]);
  const [customFolders, setCustomFolders] = useState<ScopeOption[]>([]);
  const [doneFolderIds, setDoneFolderIds] = useState<string[]>([]);
  const [selectedScopeId, setSelectedScopeId] = useState('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [triage, setTriage] = useState<TriageState>(() =>
    createInitialTriageState(),
  );
  const [archivedKeptCount, setArchivedKeptCount] = useState(0);
  const [hasMoreAssets, setHasMoreAssets] = useState(false);
  const [pageCursor, setPageCursor] = useState<PageCursor | undefined>(undefined);
  const [folderTotalCount, setFolderTotalCount] = useState(0);
  const [folderAvailableMediaCount, setFolderAvailableMediaCount] = useState(0);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [isRefreshingFolders, setIsRefreshingFolders] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bucketOpen, setBucketOpen] = useState(false);
  const [bucketExitPrompt, setBucketExitPrompt] = useState(false);
  const [isTrashingBucket, setIsTrashingBucket] = useState(false);
  const [bucketError, setBucketError] = useState<string | null>(null);
  const [manageMediaAllowed, setManageMediaAllowed] = useState(() =>
    canManageMedia(),
  );
  const [toastText, setToastText] = useState<string | null>(null);

  const cardRef = useRef<SwipeCardHandle>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const keptByFolderRef = useRef<KeptByFolderMap>({});
  const demoTrashedSetRef = useRef<Set<string>>(new Set());
  const scopeRequestTokenRef = useRef(0);
  const scopesRequestTokenRef = useRef(0);
  const isFetchingMoreRef = useRef(false);
  const isTrashingRef = useRef(false);

  const activeScopeIdRef = useRef(selectedScopeId);
  activeScopeIdRef.current = selectedScopeId;
  const customFoldersRef = useRef(customFolders);
  customFoldersRef.current = customFolders;
  const bucketRef = useRef(triage.bucket);
  bucketRef.current = triage.bucket;
  const sessionKeptRef = useRef(triage.sessionKeptIds);
  sessionKeptRef.current = triage.sessionKeptIds;
  const lastKeptAssetRef = useRef(triage.lastKeptAsset);
  lastKeptAssetRef.current = triage.lastKeptAsset;
  const mediaFilterRef = useRef(mediaFilter);
  mediaFilterRef.current = mediaFilter;
  const sortOrderRef = useRef(sortOrder);
  sortOrderRef.current = sortOrder;
  const hasMoreAssetsRef = useRef(hasMoreAssets);
  hasMoreAssetsRef.current = hasMoreAssets;
  const pageCursorRef = useRef(pageCursor);
  pageCursorRef.current = pageCursor;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const permissionStateRef = useRef(permissionState);
  permissionStateRef.current = permissionState;

  const getDemoScopeExcludeSet = useCallback((bucket: BucketEntry[]) => {
    const merged = new Set<string>(demoTrashedSetRef.current);
    for (let i = 0; i < bucket.length; i++) {
      merged.add(bucket[i].asset.id);
    }
    return merged;
  }, []);

  const doneFolderSet = useMemo(() => new Set(doneFolderIds), [doneFolderIds]);

  const persistMetaNow = useCallback(
    (snapshot: {
      bucketEntries: BucketEntry[];
      doneFolderIds: string[];
      customFolders: ScopeOption[];
      totalKeptCount: number;
      totalTrashedCount: number;
      sortOrder: SortOrder;
      mediaFilter: MediaFilter;
      themePreference: ThemePreference;
    }) => saveSessionMeta(snapshot),
    [],
  );

  const commitSessionKeptToFolder = useCallback(
    async (folderId: string, ids: string[]) => {
      if (ids.length === 0) return;
      const updated = mergeKeptForFolder(keptByFolderRef.current, folderId, ids);
      if (updated === keptByFolderRef.current) return;
      keptByFolderRef.current = updated;
      setArchivedKeptCount(countAllKeptIds(updated));
      await saveKeptByFolder(updated);
    },
    [],
  );

  const refreshScopes = useCallback(
    async (filter: MediaFilter, demoMode: boolean, preserveEmpty = true) => {
      const reqId = ++scopesRequestTokenRef.current;
      try {
        const list = demoMode
          ? getDemoScopes(filter, getDemoScopeExcludeSet(bucketRef.current))
          : await loadScopes(filter);
        if (!mountedRef.current || reqId !== scopesRequestTokenRef.current) return;
        setScopes((prev) =>
          preserveEmpty
            ? mergeScopesPreservingZero(prev, list, activeScopeIdRef.current)
            : list,
        );
        if (!demoMode && customFoldersRef.current.length > 0) {
          const updatedCustom = await refreshCustomFolderCounts(
            customFoldersRef.current,
            filter,
          );
          if (!mountedRef.current || reqId !== scopesRequestTokenRef.current) return;
          setCustomFolders(updatedCustom);
        }
      } catch {
        if (mountedRef.current && reqId === scopesRequestTokenRef.current) {
          setToastText('Could not refresh device folders');
        }
      }
    },
    [getDemoScopeExcludeSet],
  );

  const loadQueueForScope = useCallback(
    async (params: {
      scopeId: string;
      order: SortOrder;
      filter: MediaFilter;
      demoMode: boolean;
      extraSkipIds?: string[];
      fallbackCount?: number;
      overrideSessionKept?: string[];
    }) => {
      const reqId = ++scopeRequestTokenRef.current;
      isFetchingMoreRef.current = false;
      const activeSessionKept = params.overrideSessionKept ?? sessionKeptRef.current;
      const extraSet =
        params.extraSkipIds && params.extraSkipIds.length > 0
          ? new Set(params.extraSkipIds)
          : undefined;
      const skip = getExcludedIdsForScope(
        keptByFolderRef.current,
        params.scopeId,
        activeSessionKept,
        bucketRef.current,
        extraSet,
      );

      if (params.demoMode) {
        const bucketOnlySkip = getDemoScopeExcludeSet(bucketRef.current);
        const rawInDemo = getDemoAssets(
          params.scopeId,
          params.order,
          params.filter,
          bucketOnlySkip,
        );
        const demoAssets = getDemoAssets(
          params.scopeId,
          params.order,
          params.filter,
          skip,
        );
        if (!mountedRef.current || reqId !== scopeRequestTokenRef.current) return;
        setTriage((prev) => ({
          ...prev,
          queue: demoAssets,
          lastKeptAsset: null,
          folderReviewedCount: 0,
          folderTrashedCount: 0,
          folderKeptCount: 0,
        }));
        setFolderTotalCount(demoAssets.length);
        setFolderAvailableMediaCount(rawInDemo.length);
        setHasMoreAssets(false);
        setPageCursor(undefined);
        setIsFetchingMore(false);
        return;
      }

      setIsFetchingMore(true);
      try {
        const page = await fetchUntriagedPage({
          scopeId: params.scopeId,
          sortOrder: params.order,
          mediaFilter: params.filter,
          skipIds: skip,
          targetCount: 16,
          shouldCancel: () =>
            !mountedRef.current || reqId !== scopeRequestTokenRef.current,
        });
        if (!mountedRef.current || reqId !== scopeRequestTokenRef.current) return;
        const inFolderBucket = countBucketForScope(bucketRef.current, params.scopeId);
        const availableMedia = Math.max(0, page.unskippedTotalCount - inFolderBucket);

        setTriage((prev) => ({
          ...prev,
          queue: page.assets,
          lastKeptAsset: null,
          folderReviewedCount: 0,
          folderTrashedCount: 0,
          folderKeptCount: 0,
        }));
        setFolderAvailableMediaCount(availableMedia);
        setFolderTotalCount(
          !page.hasNextPage
            ? page.assets.length
            : page.totalCount || params.fallbackCount || page.assets.length,
        );
        setHasMoreAssets(page.hasNextPage);
        setPageCursor(page.cursor);
      } catch {
        if (mountedRef.current && reqId === scopeRequestTokenRef.current) {
          setToastText('Could not load folder items');
        }
      } finally {
        if (mountedRef.current && reqId === scopeRequestTokenRef.current) {
          setIsFetchingMore(false);
        }
      }
    },
    [getDemoScopeExcludeSet],
  );

  const bootstrap = useCallback(
    async (forceDemo = false) => {
      try {
        const progress = await loadProgress();
        if (!mountedRef.current) return;
        keptByFolderRef.current = progress.keptByFolder;
        setArchivedKeptCount(countAllKeptIds(progress.keptByFolder));
        setDoneFolderIds(progress.doneFolderIds);
        setCustomFolders(progress.customFolders);
        customFoldersRef.current = progress.customFolders;
        setSortOrder(progress.sortOrder);
        setMediaFilter(progress.mediaFilter);
        setThemePreference(progress.themePreference);
        setManageMediaAllowed(canManageMedia());

        const initialState = createInitialTriageState(
          progress.totalKeptCount,
          progress.totalTrashedCount,
          progress.bucketEntries,
        );
        bucketRef.current = initialState.bucket;
        setTriage(initialState);

        if (forceDemo || Platform.OS === 'web') {
          setAccessPrivileges('all');
          setScopes(
            getDemoScopes(
              progress.mediaFilter,
              getDemoScopeExcludeSet(progress.bucketEntries),
            ),
          );
          setPermissionState('demo');
          setViewMode('folders');
          return;
        }

        const perm = await requestGalleryPermission();
        if (!mountedRef.current) return;
        setAccessPrivileges(perm.accessPrivileges);
        if (perm.status === 'blocked') {
          setPermissionState('blocked');
          return;
        }
        if (perm.status !== 'granted') {
          setPermissionState('denied');
          return;
        }

        setPermissionState('granted');
        const scopeList = await loadScopes(progress.mediaFilter);
        if (!mountedRef.current) return;
        setScopes(scopeList);
        if (progress.customFolders.length > 0) {
          const updatedCustom = await refreshCustomFolderCounts(
            progress.customFolders,
            progress.mediaFilter,
          );
          if (mountedRef.current) {
            setCustomFolders(updatedCustom);
          }
        }
        setViewMode('folders');
      } catch {
        if (!mountedRef.current) return;
        setAccessPrivileges('none');
        setPermissionState('denied');
        setToastText('Could not access device gallery permissions');
      }
    },
    [getDemoScopeExcludeSet],
  );

  useEffect(() => {
    void bootstrap(false);
  }, [bootstrap]);

  const latestSnapshotRef = useRef({
    bucketEntries: triage.bucket,
    doneFolderIds,
    customFolders,
    totalKeptCount: triage.totalKeptCount,
    totalTrashedCount: triage.totalTrashedCount,
    sortOrder,
    mediaFilter,
    themePreference,
  });
  latestSnapshotRef.current = {
    bucketEntries: triage.bucket,
    doneFolderIds,
    customFolders,
    totalKeptCount: triage.totalKeptCount,
    totalTrashedCount: triage.totalTrashedCount,
    sortOrder,
    mediaFilter,
    themePreference,
  };

  useEffect(() => {
    if (permissionState === 'loading') return;
    const timer = setTimeout(() => {
      void persistMetaNow(latestSnapshotRef.current);
      if (sessionKeptRef.current.length > 0) {
        void commitSessionKeptToFolder(
          activeScopeIdRef.current,
          sessionKeptRef.current,
        );
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [
    commitSessionKeptToFolder,
    customFolders,
    doneFolderIds,
    mediaFilter,
    permissionState,
    persistMetaNow,
    sortOrder,
    themePreference,
    triage.bucket,
    triage.sessionKeptIds,
    triage.totalTrashedCount,
    triage.totalKeptCount,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const currentPerm = permissionStateRef.current;
      if (currentPerm === 'loading') return;

      if (nextState === 'background' || nextState === 'inactive') {
        void persistMetaNow(latestSnapshotRef.current);
        if (sessionKeptRef.current.length > 0) {
          void commitSessionKeptToFolder(
            activeScopeIdRef.current,
            sessionKeptRef.current,
          );
        }
      } else if (nextState === 'active') {
        setManageMediaAllowed(canManageMedia());
        if (Platform.OS !== 'web' && currentPerm !== 'demo') {
          void getGalleryPermissionStatus()
            .then((perm) => {
              if (!mountedRef.current) return;
              setAccessPrivileges(perm.accessPrivileges);
              if (currentPerm === 'granted' && perm.status !== 'granted') {
                setPermissionState(perm.status === 'blocked' ? 'blocked' : 'denied');
                setViewMode('folders');
                return;
              }
              if (
                (currentPerm === 'denied' || currentPerm === 'blocked') &&
                perm.status === 'granted'
              ) {
                void bootstrap(false);
                return;
              }
              if (perm.status === 'granted' && viewModeRef.current === 'folders') {
                void refreshScopes(mediaFilterRef.current, false);
              }
            })
            .catch(() => {
              // Ignore transient foreground permission query error
            });
        }
      }
    });
    return () => sub.remove();
  }, [bootstrap, commitSessionKeptToFolder, persistMetaNow, refreshScopes]);

  // Prefetch next MediaStore page cleanly via keyset cursor without self-canceling on state updates
  const maybePrefetchNextPage = useCallback(() => {
    if (
      viewModeRef.current !== 'deck' ||
      permissionStateRef.current !== 'granted' ||
      !hasMoreAssetsRef.current ||
      isFetchingMoreRef.current
    ) {
      return;
    }

    const reqId = scopeRequestTokenRef.current;
    const scopeId = activeScopeIdRef.current;
    const order = sortOrderRef.current;
    const filter = mediaFilterRef.current;
    const cursor = pageCursorRef.current;

    isFetchingMoreRef.current = true;
    setIsFetchingMore(true);

    const excluded = getExcludedIdsForScope(
      keptByFolderRef.current,
      scopeId,
      sessionKeptRef.current,
      bucketRef.current,
    );

    void fetchUntriagedPage({
      scopeId,
      sortOrder: order,
      mediaFilter: filter,
      cursor,
      targetCount: 60,
      skipIds: excluded,
      shouldCancel: () =>
        !mountedRef.current || reqId !== scopeRequestTokenRef.current,
    })
      .then((page) => {
        if (!mountedRef.current || reqId !== scopeRequestTokenRef.current) return;
        const latestExcluded = getExcludedIdsForScope(
          keptByFolderRef.current,
          scopeId,
          sessionKeptRef.current,
          bucketRef.current,
        );
        setTriage((prev) => {
          const nextQueue = appendUniqueAssets(prev.queue, page.assets, latestExcluded);
          if (!page.hasNextPage) {
            setFolderTotalCount(prev.folderReviewedCount + nextQueue.length);
          } else if (page.scannedSkippedCount > 0) {
            setFolderTotalCount((prevTotal) =>
              Math.max(
                prev.folderReviewedCount + nextQueue.length,
                prevTotal - page.scannedSkippedCount,
              ),
            );
          }
          return {
            ...prev,
            queue: nextQueue,
          };
        });
        setHasMoreAssets(page.hasNextPage);
        setPageCursor(page.cursor);
      })
      .catch(() => {
        if (mountedRef.current && reqId === scopeRequestTokenRef.current) {
          setToastText('Could not load additional items');
        }
      })
      .finally(() => {
        isFetchingMoreRef.current = false;
        if (mountedRef.current) {
          setIsFetchingMore(false);
        }
      });
  }, []);

  useEffect(() => {
    if (
      viewMode !== 'deck' ||
      permissionState !== 'granted' ||
      !hasMoreAssets ||
      triage.queue.length > 24
    ) {
      return;
    }
    maybePrefetchNextPage();
  }, [hasMoreAssets, maybePrefetchNextPage, permissionState, triage.queue.length, viewMode]);

  useEffect(() => {
    if (!toastText) return;
    const t = setTimeout(() => setToastText(null), 2600);
    return () => clearTimeout(t);
  }, [toastText]);

  const resetDeckForLoad = useCallback((fallbackCount = 0) => {
    scopeRequestTokenRef.current++;
    isFetchingMoreRef.current = false;
    setTriage((prev) => ({
      ...prev,
      queue: [],
      sessionKeptIds: [],
      lastKeptAsset: null,
      folderReviewedCount: 0,
      folderTrashedCount: 0,
      folderKeptCount: 0,
    }));
    setHasMoreAssets(false);
    setPageCursor(undefined);
    setFolderTotalCount(fallbackCount);
    setFolderAvailableMediaCount(fallbackCount);
    setIsFetchingMore(true);
  }, []);

  const handleOpenFolder = useCallback(
    async (scope: ScopeOption) => {
      void commitSessionKeptToFolder(activeScopeIdRef.current, sessionKeptRef.current);
      setSelectedScopeId(scope.id);
      activeScopeIdRef.current = scope.id;
      resetDeckForLoad(scope.count);
      setViewMode('deck');
      await loadQueueForScope({
        scopeId: scope.id,
        order: sortOrder,
        filter: mediaFilter,
        demoMode: permissionState === 'demo',
        fallbackCount: scope.count,
        overrideSessionKept: [],
      });
    },
    [commitSessionKeptToFolder, loadQueueForScope, mediaFilter, permissionState, resetDeckForLoad, sortOrder],
  );

  const handleBrowseSystemFolder = useCallback(async () => {
    try {
      const picked = await pickDeviceFolder(mediaFilter);
      if (!picked) return;
      setCustomFolders((prev) => {
        const rest = prev.filter((f) => f.id !== picked.id);
        return [picked, ...rest];
      });
      await handleOpenFolder(picked);
    } catch {
      setToastText('Could not open that folder');
    }
  }, [handleOpenFolder, mediaFilter]);

  const handleManualRefreshFolders = useCallback(async () => {
    setIsRefreshingFolders(true);
    try {
      await refreshScopes(mediaFilter, permissionState === 'demo');
    } finally {
      if (mountedRef.current) {
        setIsRefreshingFolders(false);
      }
    }
  }, [mediaFilter, permissionState, refreshScopes]);

  const handleManageLimitedAccess = useCallback(async () => {
    const opened = await openLimitedMediaPicker();
    if (!opened) {
      setToastText('Could not open system media picker');
      return;
    }
    const perm = await getGalleryPermissionStatus().catch(() => null);
    if (perm && mountedRef.current) {
      setAccessPrivileges(perm.accessPrivileges);
    }
    await refreshScopes(mediaFilter, false);
  }, [mediaFilter, refreshScopes]);

  const handleBackToFolders = useCallback(() => {
    scopeRequestTokenRef.current++;
    isFetchingMoreRef.current = false;
    setIsFetchingMore(false);
    void commitSessionKeptToFolder(activeScopeIdRef.current, sessionKeptRef.current);
    setTriage((prev) => ({
      ...prev,
      queue: [],
      sessionKeptIds: [],
      lastKeptAsset: null,
    }));
    setViewMode('folders');
    void refreshScopes(mediaFilter, permissionState === 'demo');
  }, [commitSessionKeptToFolder, mediaFilter, permissionState, refreshScopes]);

  // Android hardware back: closes modals -> leaves Deck -> prompts Bucket before exiting app
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isTrashingBucket) return true;
      if (bucketOpen) {
        setBucketOpen(false);
        setBucketExitPrompt(false);
        setBucketError(null);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (viewMode === 'deck') {
        handleBackToFolders();
        return true;
      }
      if (
        triage.bucket.length > 0 &&
        (permissionState === 'granted' || permissionState === 'demo')
      ) {
        setBucketExitPrompt(true);
        setBucketError(null);
        setBucketOpen(true);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    bucketOpen,
    handleBackToFolders,
    isTrashingBucket,
    permissionState,
    settingsOpen,
    triage.bucket.length,
    viewMode,
  ]);

  const handleToggleFolderDone = useCallback(
    async (folderId: string) => {
      if (!folderId || folderId === 'all') return;
      const isMarkingDone = !doneFolderSet.has(folderId);
      setDoneFolderIds((prev) => toggleDoneFolderId(prev, folderId));

      if (!isMarkingDone) {
        // Reopening a folder clears kept flags for that folder so user can browse all remaining items again.
        const nextKept = clearKeptForFolder(keptByFolderRef.current, folderId);
        keptByFolderRef.current = nextKept;
        setArchivedKeptCount(countAllKeptIds(nextKept));
        void saveKeptByFolder(nextKept);
        setToastText('Folder reopened — remaining items ready to review');

        if (viewMode === 'deck' && activeScopeIdRef.current === folderId) {
          resetDeckForLoad(0);
          await loadQueueForScope({
            scopeId: folderId,
            order: sortOrder,
            filter: mediaFilter,
            demoMode: permissionState === 'demo',
            overrideSessionKept: [],
          });
        }
      } else {
        setToastText('Folder marked as Done');
      }
    },
    [doneFolderSet, loadQueueForScope, mediaFilter, permissionState, resetDeckForLoad, sortOrder, viewMode],
  );

  const handleMarkDoneAndGoBack = useCallback(() => {
    if (selectedScopeId !== 'all' && !doneFolderSet.has(selectedScopeId)) {
      setDoneFolderIds((prev) => toggleDoneFolderId(prev, selectedScopeId));
      setToastText('Folder marked as Done');
    }
    handleBackToFolders();
  }, [doneFolderSet, handleBackToFolders, selectedScopeId]);

  const handleReviewFolderAgain = useCallback(async () => {
    const scopeId = activeScopeIdRef.current;
    const nextKept = clearKeptForFolder(keptByFolderRef.current, scopeId);
    keptByFolderRef.current = nextKept;
    setArchivedKeptCount(countAllKeptIds(nextKept));
    void saveKeptByFolder(nextKept);

    if (doneFolderSet.has(scopeId)) {
      setDoneFolderIds((prev) => toggleDoneFolderId(prev, scopeId));
    }

    resetDeckForLoad(0);
    await loadQueueForScope({
      scopeId,
      order: sortOrder,
      filter: mediaFilter,
      demoMode: permissionState === 'demo',
      overrideSessionKept: [],
    });
  }, [doneFolderSet, loadQueueForScope, mediaFilter, permissionState, resetDeckForLoad, sortOrder]);

  const handleSwipeComplete = useCallback((action: TriageAction) => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(
        action === 'trash'
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light,
      );
    }

    setTriage((prev) => swipeTopPhoto(prev, action, activeScopeIdRef.current));
  }, []);

  // Only Keep can be undone; left-swiped items queue into the Bucket for Android Recycle Bin.
  const handleUndoKeep = useCallback(() => {
    const undone = lastKeptAssetRef.current;
    if (!undone) return;
    const nextKept = removeKeptIdForFolder(
      keptByFolderRef.current,
      activeScopeIdRef.current,
      undone.id,
    );
    if (nextKept !== keptByFolderRef.current) {
      keptByFolderRef.current = nextKept;
      setArchivedKeptCount(countAllKeptIds(nextKept));
      void saveKeptByFolder(nextKept);
    }
    setTriage((prev) => undoLastKeep(prev));
  }, []);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      viewMode !== 'deck' ||
      settingsOpen ||
      bucketOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cardRef.current?.triggerSwipe('trash');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        cardRef.current?.triggerSwipe('keep');
      } else if (e.key.toLowerCase() === 'z' || e.key === 'Backspace') {
        handleUndoKeep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bucketOpen, handleUndoKeep, settingsOpen, viewMode]);

  const handleOpenBucket = useCallback(() => {
    setBucketExitPrompt(false);
    setBucketError(null);
    setBucketOpen(true);
  }, []);

  const handleRescueFromBucket = useCallback((assetId: string) => {
    setBucketError(null);
    setTriage((prev) => rescueFromBucket(prev, assetId, activeScopeIdRef.current));
    setToastText('Item removed from Trash Bucket');
  }, []);

  const handleRescueAllFromBucket = useCallback(() => {
    setBucketError(null);
    setTriage((prev) => clearBucket(prev, activeScopeIdRef.current));
    setBucketOpen(false);
    setToastText('Cleared all items from Trash Bucket');
  }, []);

  const handleMoveBucketToRecycleBin = useCallback(async () => {
    if (isTrashingRef.current) return;
    const entries = bucketRef.current;
    if (entries.length === 0) {
      setBucketOpen(false);
      setBucketExitPrompt(false);
      return;
    }

    isTrashingRef.current = true;
    setIsTrashingBucket(true);
    setBucketError(null);
    const isDemo = permissionState === 'demo';
    const ids = entries.map((e) => e.asset.id);

    try {
      const result = await trashAssetBatch(ids, isDemo);

      if (result.status === 'unsupported') {
        setBucketError(
          'Android Recycle Bin requires Android 11 or newer. Nothing was removed.',
        );
        return;
      }

      if (result.status === 'cancelled') {
        setBucketError(
          'Recycle Bin confirmation cancelled — items stay safely in your Bucket.',
        );
        return;
      }

      if (isDemo) {
        for (const id of result.trashedIds) {
          demoTrashedSetRef.current.add(id);
        }
      }

      setTriage((prev) =>
        commitBucketTrash(prev, result.trashedIds, result.notFoundIds),
      );
      void refreshScopes(mediaFilter, isDemo);

      const movedCount = result.trashedIds.length;
      const missingCount = result.notFoundIds.length;
      if (result.status === 'partial') {
        setBucketError(
          `Moved ${movedCount} to Recycle Bin; remaining items stayed in Bucket after cancel.`,
        );
        return;
      }

      setBucketOpen(false);
      const shouldExitAfter = bucketExitPrompt;
      setBucketExitPrompt(false);
      if (movedCount === 0 && missingCount > 0) {
        setToastText(
          `Removed ${missingCount} already-deleted ${missingCount === 1 ? 'item' : 'items'} from Bucket`,
        );
      } else {
        setToastText(
          `Moved ${movedCount} ${movedCount === 1 ? 'item' : 'items'} to Recycle Bin`,
        );
      }

      if (shouldExitAfter && Platform.OS === 'android') {
        void Promise.all([
          commitSessionKeptToFolder(activeScopeIdRef.current, sessionKeptRef.current),
          persistMetaNow({
            ...latestSnapshotRef.current,
            bucketEntries: [],
            totalTrashedCount: latestSnapshotRef.current.totalTrashedCount + movedCount,
          }),
        ]).finally(() => {
          BackHandler.exitApp();
        });
      }
    } catch {
      setBucketError('Could not move Bucket items to Recycle Bin. Try again.');
    } finally {
      isTrashingRef.current = false;
      if (mountedRef.current) {
        setIsTrashingBucket(false);
      }
    }
  }, [bucketExitPrompt, commitSessionKeptToFolder, mediaFilter, permissionState, persistMetaNow, refreshScopes]);

  const handleExitKeepInBucket = useCallback(() => {
    setBucketOpen(false);
    setBucketExitPrompt(false);
    void Promise.all([
      commitSessionKeptToFolder(activeScopeIdRef.current, sessionKeptRef.current),
      persistMetaNow(latestSnapshotRef.current),
    ]).finally(() => {
      if (Platform.OS === 'android') {
        BackHandler.exitApp();
      }
    });
  }, [commitSessionKeptToFolder, persistMetaNow]);

  const handleSortChange = async (nextOrder: SortOrder) => {
    void commitSessionKeptToFolder(activeScopeIdRef.current, sessionKeptRef.current);
    setSortOrder(nextOrder);
    if (viewMode === 'deck') {
      resetDeckForLoad(0);
      await loadQueueForScope({
        scopeId: selectedScopeId,
        order: nextOrder,
        filter: mediaFilter,
        demoMode: permissionState === 'demo',
        overrideSessionKept: [],
      });
    } else {
      setTriage((prev) => ({ ...prev, sessionKeptIds: [], lastKeptAsset: null }));
    }
  };

  const handleMediaFilterChange = async (nextFilter: MediaFilter) => {
    void commitSessionKeptToFolder(activeScopeIdRef.current, sessionKeptRef.current);
    setMediaFilter(nextFilter);
    if (viewMode === 'deck') {
      resetDeckForLoad(0);
    } else {
      setTriage((prev) => ({ ...prev, sessionKeptIds: [], lastKeptAsset: null }));
    }
    await refreshScopes(nextFilter, permissionState === 'demo', false);
    if (viewMode === 'deck') {
      await loadQueueForScope({
        scopeId: selectedScopeId,
        order: sortOrder,
        filter: nextFilter,
        demoMode: permissionState === 'demo',
        overrideSessionKept: [],
      });
    }
  };

  const handleResetKept = async () => {
    setSettingsOpen(false);
    keptByFolderRef.current = {};
    setArchivedKeptCount(0);
    void saveKeptByFolder({});
    if (viewMode === 'deck') {
      resetDeckForLoad(0);
    } else {
      setTriage((prev) => ({ ...prev, sessionKeptIds: [], lastKeptAsset: null }));
    }
    await refreshScopes(mediaFilter, permissionState === 'demo');
    if (viewMode === 'deck') {
      await loadQueueForScope({
        scopeId: selectedScopeId,
        order: sortOrder,
        filter: mediaFilter,
        demoMode: permissionState === 'demo',
        overrideSessionKept: [],
      });
    }
    setToastText('Previously kept items restored to folders');
  };

  const handlePlayVideo = useCallback(async (asset: PhotoAsset) => {
    if (typeof asset.uri !== 'string') return;
    const opened = await openMediaExternally(asset.uri, asset.mediaType ?? 'video');
    if (!opened && mountedRef.current) {
      setToastText('No video player app available');
    }
  }, []);

  const handleOpenManageMedia = useCallback(async () => {
    const opened = await openManageMediaSettings();
    if (!opened && mountedRef.current) {
      setToastText('Media management setting is unavailable on this device');
    }
  }, []);

  const handlePressTrash = useCallback(() => {
    cardRef.current?.triggerSwipe('trash');
  }, []);

  const handlePressKeep = useCallback(() => {
    cardRef.current?.triggerSwipe('keep');
  }, []);

  const totalKeptTrackingCount = useMemo(
    () =>
      countAllKeptIds(
        mergeKeptForFolder(
          keptByFolderRef.current,
          selectedScopeId,
          triage.sessionKeptIds,
        ),
      ),
    // archivedKeptCount ensures memo recomputes whenever keptByFolderRef mutates
    [archivedKeptCount, selectedScopeId, triage.sessionKeptIds],
  );

  const rawScopes =
    customFolders.length === 0
      ? scopes
      : [
          ...scopes.slice(0, 1),
          ...customFolders,
          ...scopes.slice(1).filter((s) => !customFolders.some((c) => c.id === s.id)),
        ];

  const displayScopes = useMemo(
    () =>
      rawScopes.map((scope) => {
        const inBucket = countBucketForScope(triage.bucket, scope.id);
        return inBucket > 0
          ? { ...scope, count: Math.max(0, scope.count - inBucket) }
          : scope;
      }),
    [rawScopes, triage.bucket],
  );

  const activeScope = displayScopes.find((s) => s.id === selectedScopeId) ?? {
    id: selectedScopeId,
    title: 'Selected Folder',
    count: folderTotalCount,
  };

  const progressDenom = Math.max(
    folderTotalCount,
    triage.folderReviewedCount + triage.queue.length,
  );
  const progressRatio =
    progressDenom > 0
      ? Math.min(1, triage.folderReviewedCount / progressDenom)
      : 0;
  const topAsset = triage.queue[0];
  const nextAsset = triage.queue[1];

  const remainingUnbucketedInFolder = Math.max(
    0,
    folderAvailableMediaCount -
      Math.max(
        triage.folderTrashedCount,
        countBucketForScope(triage.bucket, selectedScopeId),
      ),
  );
  const hasKeptToReReview =
    !topAsset && !isFetchingMore && remainingUnbucketedInFolder > 0;

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.safe, { backgroundColor: palette.background }]}
      >
        <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} />

        {permissionState === 'loading' ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={palette.ink} />
            <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
              Scanning device folders...
            </Text>
          </View>
        ) : permissionState === 'denied' || permissionState === 'blocked' ? (
          <View style={styles.centerState}>
            <View
              style={[
                styles.permissionIcon,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.outline,
                },
              ]}
            >
              <Ionicons name="folder-open-outline" size={32} color={palette.ink} />
            </View>
            <Text style={[styles.stateTitle, { color: palette.ink }]}>
              Open Your Folders
            </Text>
            <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
              {permissionState === 'blocked'
                ? 'Photos & videos permission was denied in Android Settings. Enable storage access there to scan folders.'
                : 'Flick reads photos & videos directly on your phone. Left swipe queues items into your Trash Bucket so you can move them to Android Recycle Bin in one tap.'}
            </Text>
            <Pressable
              onPress={() =>
                permissionState === 'blocked'
                  ? void Linking.openSettings()
                  : void bootstrap(false)
              }
              style={[styles.actionPill, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.actionPillText, { color: palette.onAccent }]}>
                {permissionState === 'blocked'
                  ? 'Open App Settings'
                  : 'Grant Gallery Access'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void bootstrap(true)}
              style={[
                styles.ghostPill,
                {
                  backgroundColor: palette.surfaceTonal,
                  borderColor: palette.outline,
                },
              ]}
            >
              <Text style={[styles.ghostPillText, { color: palette.ink }]}>
                Try Sample Folders
              </Text>
            </Pressable>
          </View>
        ) : viewMode === 'folders' ? (
          <FolderBrowser
            palette={palette}
            isDemoMode={permissionState === 'demo'}
            isLimitedAccess={accessPrivileges === 'limited'}
            canBrowseSystemFolder={
              permissionState === 'granted' && isFlickTrashAvailable
            }
            scopes={displayScopes}
            selectedScopeId={selectedScopeId}
            doneFolderIds={doneFolderSet}
            bucketCount={triage.bucket.length}
            refreshing={isRefreshingFolders}
            onRefresh={() => void handleManualRefreshFolders()}
            onSelectFolder={(scope) => void handleOpenFolder(scope)}
            onToggleFolderDone={(id) => void handleToggleFolderDone(id)}
            onBrowseSystemFolder={() => void handleBrowseSystemFolder()}
            onManageLimitedAccess={() => void handleManageLimitedAccess()}
            onRequestRealLibrary={() => void bootstrap(false)}
            onOpenBucket={handleOpenBucket}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : (
          <View style={styles.deckShell}>
            <View style={styles.topBar}>
              <Pressable
                onPress={handleBackToFolders}
                style={[
                  styles.backChip,
                  {
                    backgroundColor: palette.surfaceTonal,
                    borderColor: palette.outline,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Back to folder list"
              >
                <Ionicons name="chevron-back" size={18} color={palette.ink} />
                <Text
                  numberOfLines={1}
                  style={[styles.backChipText, { color: palette.ink }]}
                >
                  {activeScope.title}
                </Text>
              </Pressable>

              <View style={styles.topActions}>
                <Pressable
                  onPress={handleOpenBucket}
                  style={[
                    styles.bucketChip,
                    {
                      backgroundColor:
                        triage.bucket.length > 0
                          ? palette.tossContainer
                          : palette.surfaceTonal,
                      borderColor:
                        triage.bucket.length > 0 ? palette.toss : palette.outline,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Open trash bucket with ${triage.bucket.length} items`}
                >
                  <Ionicons
                    name="trash-outline"
                    size={17}
                    color={
                      triage.bucket.length > 0 ? palette.onToss : palette.inkMuted
                    }
                  />
                  <Text
                    style={[
                      styles.bucketChipText,
                      {
                        color:
                          triage.bucket.length > 0
                            ? palette.onToss
                            : palette.inkMuted,
                      },
                    ]}
                  >
                    {triage.bucket.length.toLocaleString()}
                  </Text>
                </Pressable>

                {selectedScopeId !== 'all' ? (
                  <Pressable
                    onPress={() => void handleToggleFolderDone(selectedScopeId)}
                    style={[
                      styles.doneChip,
                      {
                        backgroundColor: doneFolderSet.has(selectedScopeId)
                          ? palette.keepContainer
                          : palette.surfaceTonal,
                        borderColor: doneFolderSet.has(selectedScopeId)
                          ? palette.keep
                          : palette.outline,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      doneFolderSet.has(selectedScopeId)
                        ? 'Reopen folder'
                        : 'Mark folder as done'
                    }
                  >
                    <Ionicons
                      name={
                        doneFolderSet.has(selectedScopeId)
                          ? 'checkmark-circle'
                          : 'checkmark-circle-outline'
                      }
                      size={18}
                      color={
                        doneFolderSet.has(selectedScopeId)
                          ? palette.onKeep
                          : palette.ink
                      }
                    />
                    <Text
                      style={[
                        styles.doneChipText,
                        {
                          color: doneFolderSet.has(selectedScopeId)
                            ? palette.onKeep
                            : palette.ink,
                        },
                      ]}
                    >
                      {doneFolderSet.has(selectedScopeId) ? 'Done' : 'Set Done'}
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => setSettingsOpen(true)}
                  style={[
                    styles.iconBtn,
                    {
                      backgroundColor: palette.surfaceTonal,
                      borderColor: palette.outline,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Open settings"
                >
                  <Ionicons name="settings-outline" size={20} color={palette.ink} />
                </Pressable>
              </View>
            </View>

            <View style={styles.rollStrip}>
              <Text style={[styles.rollLabel, { color: palette.inkMuted }]}>
                {formatFolderCounter(triage.folderReviewedCount, progressDenom)}
              </Text>
              <Text style={[styles.rollLabel, { color: palette.inkMuted }]}>
                {triage.folderTrashedCount} BUCKET · {triage.folderKeptCount} KEPT
              </Text>
            </View>

            <View
              style={[
                styles.progressTrack,
                { backgroundColor: palette.surfaceTonal },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: palette.accent,
                    width: `${Math.round(progressRatio * 100)}%`,
                  },
                ]}
              />
            </View>

            <View style={styles.cardStage}>
              {topAsset ? (
                <SwipeCard
                  ref={cardRef}
                  asset={topAsset}
                  nextAsset={nextAsset}
                  palette={palette}
                  onSwipe={handleSwipeComplete}
                  onPlayVideo={
                    Platform.OS === 'android' && isFlickTrashAvailable
                      ? handlePlayVideo
                      : undefined
                  }
                />
              ) : isFetchingMore ? (
                <View style={styles.centerState}>
                  <ActivityIndicator size="large" color={palette.ink} />
                  <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
                    Loading folder media...
                  </Text>
                </View>
              ) : hasKeptToReReview ? (
                <View
                  style={[
                    styles.emptyDeckCard,
                    {
                      backgroundColor: palette.surfaceElevated,
                      borderColor: palette.outline,
                    },
                  ]}
                >
                  <Ionicons name="refresh-outline" size={38} color={palette.ink} />
                  <Text style={[styles.stateTitle, { color: palette.ink }]}>
                    {remainingUnbucketedInFolder.toLocaleString()} Kept{' '}
                    {remainingUnbucketedInFolder === 1 ? 'Item' : 'Items'} Remaining
                  </Text>
                  <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
                    You finished this pass, and{' '}
                    {remainingUnbucketedInFolder.toLocaleString()} non-trashed{' '}
                    {remainingUnbucketedInFolder === 1 ? 'item stays' : 'items stay'} in
                    this folder. Want another pass to delete more?
                  </Text>
                  <Pressable
                    onPress={() => void handleReviewFolderAgain()}
                    style={[styles.actionPill, { backgroundColor: palette.accent }]}
                  >
                    <Text
                      style={[styles.actionPillText, { color: palette.onAccent }]}
                    >
                      Review {remainingUnbucketedInFolder.toLocaleString()} Items Again
                    </Text>
                  </Pressable>
                  {selectedScopeId !== 'all' && !doneFolderSet.has(selectedScopeId) ? (
                    <Pressable
                      onPress={handleMarkDoneAndGoBack}
                      style={[
                        styles.ghostPill,
                        {
                          backgroundColor: palette.surfaceTonal,
                          borderColor: palette.outline,
                        },
                      ]}
                    >
                      <Text style={[styles.ghostPillText, { color: palette.ink }]}>
                        Set Done & Go Back
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={handleBackToFolders}
                      style={[
                        styles.ghostPill,
                        {
                          backgroundColor: palette.surfaceTonal,
                          borderColor: palette.outline,
                        },
                      ]}
                    >
                      <Text style={[styles.ghostPillText, { color: palette.ink }]}>
                        Choose Another Folder
                      </Text>
                    </Pressable>
                  )}
                </View>
              ) : (
                <View
                  style={[
                    styles.emptyDeckCard,
                    {
                      backgroundColor: palette.surfaceElevated,
                      borderColor: palette.outline,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      triage.folderReviewedCount === 0 && folderTotalCount === 0
                        ? 'folder-open-outline'
                        : 'checkmark-done'
                    }
                    size={38}
                    color={
                      triage.folderReviewedCount === 0 && folderTotalCount === 0
                        ? palette.inkMuted
                        : palette.onKeep
                    }
                  />
                  <Text style={[styles.stateTitle, { color: palette.ink }]}>
                    {triage.folderReviewedCount === 0 && folderTotalCount === 0
                      ? 'No Gallery Media Here'
                      : 'Folder Cleared'}
                  </Text>
                  <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
                    {triage.folderReviewedCount === 0 && folderTotalCount === 0
                      ? 'Only Android-indexed photos & videos can be sent to Recycle Bin. Try another folder or check Media Type in Settings.'
                      : `${triage.folderTrashedCount.toLocaleString()} queued to Bucket · ${triage.totalTrashedCount.toLocaleString()} moved to Recycle Bin across device.`}
                  </Text>
                  {triage.bucket.length > 0 ? (
                    <Pressable
                      onPress={handleOpenBucket}
                      style={[
                        styles.actionPill,
                        { backgroundColor: palette.tossFilled },
                      ]}
                    >
                      <Text style={[styles.actionPillText, { color: '#FFFFFF' }]}>
                        Move {triage.bucket.length.toLocaleString()} to Recycle Bin
                      </Text>
                    </Pressable>
                  ) : selectedScopeId !== 'all' && !doneFolderSet.has(selectedScopeId) ? (
                    <Pressable
                      onPress={handleMarkDoneAndGoBack}
                      style={[styles.actionPill, { backgroundColor: palette.accent }]}
                    >
                      <Text
                        style={[styles.actionPillText, { color: palette.onAccent }]}
                      >
                        Set Done & Go Back
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={handleBackToFolders}
                    style={[
                      styles.ghostPill,
                      {
                        backgroundColor: palette.surfaceTonal,
                        borderColor: palette.outline,
                      },
                    ]}
                  >
                    <Text style={[styles.ghostPillText, { color: palette.ink }]}>
                      Choose Another Folder
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>

            <View style={styles.dock}>
              <Pressable
                disabled={!topAsset}
                onPress={handlePressTrash}
                style={[
                  styles.dockActionBtn,
                  {
                    backgroundColor: palette.tossContainer,
                    borderColor: palette.toss,
                    opacity: topAsset ? 1 : 0.4,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Add item to Trash Bucket"
              >
                <Ionicons name="trash-outline" size={20} color={palette.onToss} />
                <Text style={[styles.dockActionText, { color: palette.onToss }]}>
                  Trash
                </Text>
              </Pressable>

              <Pressable
                disabled={!triage.lastKeptAsset}
                onPress={handleUndoKeep}
                style={[
                  styles.undoKeepBtn,
                  {
                    backgroundColor: palette.surfaceTonal,
                    borderColor: palette.outline,
                    opacity: triage.lastKeptAsset ? 1 : 0.35,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Undo last keep"
              >
                <Ionicons name="arrow-undo" size={18} color={palette.ink} />
              </Pressable>

              <Pressable
                disabled={!topAsset}
                onPress={handlePressKeep}
                style={[
                  styles.dockActionBtn,
                  {
                    backgroundColor: palette.keepContainer,
                    borderColor: palette.keep,
                    opacity: topAsset ? 1 : 0.4,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Keep item"
              >
                <Ionicons name="checkmark" size={20} color={palette.onKeep} />
                <Text style={[styles.dockActionText, { color: palette.onKeep }]}>
                  Keep
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {toastText ? (
          <View
            pointerEvents="none"
            style={[
              styles.snackbar,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.outline,
              },
            ]}
          >
            <Text style={[styles.snackbarText, { color: palette.ink }]}>
              {toastText}
            </Text>
          </View>
        ) : null}

        <BucketSheet
          visible={bucketOpen}
          palette={palette}
          bucket={triage.bucket}
          isTrashing={isTrashingBucket}
          isExitPrompt={bucketExitPrompt}
          errorMessage={bucketError}
          onRescueItem={handleRescueFromBucket}
          onRescueAll={handleRescueAllFromBucket}
          onMoveToRecycleBin={() => void handleMoveBucketToRecycleBin()}
          onExitKeepInBucket={handleExitKeepInBucket}
          onClose={() => {
            if (isTrashingBucket) return;
            setBucketOpen(false);
            setBucketExitPrompt(false);
            setBucketError(null);
          }}
        />

        <SettingsSheet
          visible={settingsOpen}
          palette={palette}
          sortOrder={sortOrder}
          mediaFilter={mediaFilter}
          themePreference={themePreference}
          keptCount={totalKeptTrackingCount}
          canManageMediaSilently={manageMediaAllowed}
          supportsManageMedia={
            Platform.OS === 'android' && isFlickTrashAvailable
          }
          onSelectSort={(order) => void handleSortChange(order)}
          onSelectMediaFilter={(filter) => void handleMediaFilterChange(filter)}
          onSelectTheme={(pref) => setThemePreference(pref)}
          onOpenManageMediaSettings={() => void handleOpenManageMedia()}
          onResetKeptHistory={() => void handleResetKept()}
          onClose={() => setSettingsOpen(false)}
        />
      </SafeAreaView>
    </View>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View
          style={[
            styles.root,
            styles.centerState,
            { backgroundColor: '#141413' },
          ]}
        >
          <Text style={[styles.stateTitle, { color: '#F7F4EC' }]}>
            Something went wrong
          </Text>
          <Pressable
            onPress={() => this.setState({ hasError: false })}
            style={[styles.actionPill, { backgroundColor: '#F7F4EC' }]}
          >
            <Text style={[styles.actionPillText, { color: '#141413' }]}>
              Reload App
            </Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <FlickMain />
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
  },
  safe: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
  },
  deckShell: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    gap: SPACING.sm,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    minHeight: TOUCH_MIN,
  },
  backChip: {
    minHeight: TOUCH_MIN,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: SPACING.sm,
    paddingRight: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  backChipText: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexShrink: 0,
  },
  bucketChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  bucketChipText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  doneChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  doneChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  iconBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rollStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rollLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  cardStage: {
    flex: 1,
    marginVertical: SPACING.xs,
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingTop: SPACING.xs,
  },
  dockActionBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  dockActionText: {
    fontSize: 15,
    fontWeight: '700',
  },
  undoKeepBtn: {
    width: 52,
    height: 56,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  emptyDeckCard: {
    flex: 1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  permissionIcon: {
    width: 68,
    height: 68,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 310,
  },
  actionPill: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
  },
  actionPillText: {
    fontSize: 15,
    fontWeight: '700',
  },
  ghostPill: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostPillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  snackbar: {
    position: 'absolute',
    bottom: 84,
    alignSelf: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  snackbarText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
