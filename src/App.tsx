import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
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
import { FolderBrowser } from './components/FolderBrowser';
import { SettingsSheet } from './components/SettingsSheet';
import { SwipeCard, SwipeCardHandle } from './components/SwipeCard';
import {
  canManageMedia,
  fetchUntriagedPage,
  getDemoAssets,
  getDemoScopes,
  loadProgress,
  loadScopes,
  openManageMediaSettings,
  openMediaExternally,
  PageCursor,
  pickDeviceFolder,
  refreshCustomFolderCounts,
  requestGalleryPermission,
  saveArchivedKeptIds,
  saveSessionMeta,
  trashAsset,
} from './galleryService';
import { isFlickTrashAvailable } from '../modules/flick-trash';
import { getPalette, RADII, SPACING, ThemePreference, TOUCH_MIN } from './theme';
import {
  appendUniqueAssets,
  createInitialTriageState,
  formatFolderCounter,
  MediaFilter,
  mergeScopesPreservingZero,
  PhotoAsset,
  restoreCancelledTrash,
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
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [manageMediaAllowed, setManageMediaAllowed] = useState(() =>
    canManageMedia(),
  );
  const [toastText, setToastText] = useState<string | null>(null);

  const cardRef = useRef<SwipeCardHandle>(null);
  const archivedKeptSetRef = useRef<Set<string>>(new Set());
  const demoTrashedSetRef = useRef<Set<string>>(new Set());
  const topAssetRef = useRef<PhotoAsset | undefined>(undefined);
  topAssetRef.current = triage.queue[0];
  const scopeRequestTokenRef = useRef(0);
  const activeScopeIdRef = useRef(selectedScopeId);
  activeScopeIdRef.current = selectedScopeId;
  const customFoldersRef = useRef(customFolders);
  customFoldersRef.current = customFolders;

  const getDemoExcludeSet = useCallback(() => {
    const merged = new Set(archivedKeptSetRef.current);
    demoTrashedSetRef.current.forEach((id) => merged.add(id));
    return merged;
  }, []);

  const doneFolderSet = useMemo(() => new Set(doneFolderIds), [doneFolderIds]);

  const persistMetaNow = useCallback(
    (snapshot: {
      sessionKeptIds: string[];
      doneFolderIds: string[];
      totalKeptCount: number;
      totalTrashedCount: number;
      sortOrder: SortOrder;
      mediaFilter: MediaFilter;
      themePreference: ThemePreference;
    }) => saveSessionMeta(snapshot),
    [],
  );

  const refreshScopes = useCallback(
    async (filter: MediaFilter, demoMode: boolean, preserveEmpty = true) => {
      const list = demoMode
        ? getDemoScopes(filter, getDemoExcludeSet())
        : await loadScopes(filter);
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
        setCustomFolders(updatedCustom);
      }
    },
    [getDemoExcludeSet],
  );

  const loadQueueForScope = useCallback(
    async (params: {
      scopeId: string;
      order: SortOrder;
      filter: MediaFilter;
      demoMode: boolean;
      extraSkipIds?: string[];
      fallbackCount?: number;
    }) => {
      const reqId = ++scopeRequestTokenRef.current;

      let skip: ReadonlySet<string> = params.demoMode
        ? getDemoExcludeSet()
        : archivedKeptSetRef.current;
      if (params.extraSkipIds && params.extraSkipIds.length > 0) {
        const merged = new Set(skip);
        for (let i = 0; i < params.extraSkipIds.length; i++) {
          merged.add(params.extraSkipIds[i]);
        }
        skip = merged;
      }

      if (params.demoMode) {
        const demoAssets = getDemoAssets(
          params.scopeId,
          params.order,
          params.filter,
          skip,
        );
        setTriage((prev) => ({
          ...prev,
          queue: demoAssets,
          lastKeptAsset: null,
          folderReviewedCount: 0,
          folderTrashedCount: 0,
          folderKeptCount: 0,
        }));
        setFolderTotalCount(demoAssets.length);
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
        });
        if (reqId !== scopeRequestTokenRef.current) return;
        setTriage((prev) => ({
          ...prev,
          queue: page.assets,
          lastKeptAsset: null,
          folderReviewedCount: 0,
          folderTrashedCount: 0,
          folderKeptCount: 0,
        }));
        setFolderTotalCount(
          !page.hasNextPage
            ? page.assets.length
            : page.totalCount || params.fallbackCount || page.assets.length,
        );
        setHasMoreAssets(page.hasNextPage);
        setPageCursor(page.cursor);
      } catch {
        if (reqId === scopeRequestTokenRef.current) {
          setToastText('Could not load folder items');
        }
      } finally {
        if (reqId === scopeRequestTokenRef.current) {
          setIsFetchingMore(false);
        }
      }
    },
    [getDemoExcludeSet],
  );

  const bootstrap = useCallback(
    async (forceDemo = false) => {
      const progress = await loadProgress();
      const archived = new Set(progress.archivedKeptIds);
      // Merge unarchived session kept IDs from prior app run so they aren't re-queued.
      for (let i = 0; i < progress.sessionKeptIds.length; i++) {
        archived.add(progress.sessionKeptIds[i]);
      }
      archivedKeptSetRef.current = archived;
      if (progress.sessionKeptIds.length > 0) {
        void saveArchivedKeptIds(Array.from(archived));
      }
      setArchivedKeptCount(archived.size);
      setDoneFolderIds(progress.doneFolderIds);
      setSortOrder(progress.sortOrder);
      setMediaFilter(progress.mediaFilter);
      setThemePreference(progress.themePreference);
      setManageMediaAllowed(canManageMedia());
      setTriage(
        createInitialTriageState(
          progress.totalKeptCount,
          progress.totalTrashedCount,
        ),
      );

      if (forceDemo || Platform.OS === 'web') {
        setScopes(getDemoScopes(progress.mediaFilter, getDemoExcludeSet()));
        setPermissionState('demo');
        setViewMode('folders');
        return;
      }

      const perm = await requestGalleryPermission();
      if (perm === 'blocked') {
        setPermissionState('blocked');
        return;
      }
      if (perm !== 'granted') {
        setPermissionState('denied');
        return;
      }

      setPermissionState('granted');
      const scopeList = await loadScopes(progress.mediaFilter);
      setScopes(scopeList);
      setViewMode('folders');
    },
    [getDemoExcludeSet],
  );

  useEffect(() => {
    void bootstrap(false);
  }, [bootstrap]);

  const latestSnapshotRef = useRef({
    sessionKeptIds: triage.sessionKeptIds,
    doneFolderIds,
    totalKeptCount: triage.totalKeptCount,
    totalTrashedCount: triage.totalTrashedCount,
    sortOrder,
    mediaFilter,
    themePreference,
  });
  latestSnapshotRef.current = {
    sessionKeptIds: triage.sessionKeptIds,
    doneFolderIds,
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
    }, 800);
    return () => clearTimeout(timer);
  }, [
    doneFolderIds,
    mediaFilter,
    permissionState,
    persistMetaNow,
    sortOrder,
    themePreference,
    triage.sessionKeptIds,
    triage.totalTrashedCount,
    triage.totalKeptCount,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (permissionState !== 'loading') {
        if (nextState === 'background' || nextState === 'inactive') {
          void persistMetaNow(latestSnapshotRef.current);
        } else if (nextState === 'active') {
          setManageMediaAllowed(canManageMedia());
          if (permissionState === 'denied' || permissionState === 'blocked') {
            void bootstrap(false);
          }
        }
      }
    });
    return () => sub.remove();
  }, [bootstrap, permissionState, persistMetaNow]);

  // Prefetch next MediaStore page cleanly via keyset cursor when queue runs low
  useEffect(() => {
    if (
      viewMode !== 'deck' ||
      permissionState !== 'granted' ||
      !hasMoreAssets ||
      isFetchingMore ||
      triage.queue.length > 24
    ) {
      return;
    }

    let cancelled = false;
    const reqId = scopeRequestTokenRef.current;
    setIsFetchingMore(true);

    const excluded = new Set(archivedKeptSetRef.current);
    for (let i = 0; i < triage.sessionKeptIds.length; i++) {
      excluded.add(triage.sessionKeptIds[i]);
    }

    void fetchUntriagedPage({
      scopeId: selectedScopeId,
      sortOrder,
      mediaFilter,
      cursor: pageCursor,
      targetCount: 60,
      skipIds: excluded,
    })
      .then((page) => {
        if (cancelled || reqId !== scopeRequestTokenRef.current) return;
        setTriage((prev) => {
          const nextQueue = appendUniqueAssets(prev.queue, page.assets, excluded);
          if (!page.hasNextPage) {
            setFolderTotalCount(prev.folderReviewedCount + nextQueue.length);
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
        if (!cancelled && reqId === scopeRequestTokenRef.current) {
          setToastText('Could not load additional items');
        }
      })
      .finally(() => {
        if (!cancelled && reqId === scopeRequestTokenRef.current) {
          setIsFetchingMore(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    hasMoreAssets,
    isFetchingMore,
    mediaFilter,
    pageCursor,
    permissionState,
    selectedScopeId,
    sortOrder,
    triage.queue.length,
    triage.sessionKeptIds,
    viewMode,
  ]);

  // Pre-warm disk cache only for upcoming photos (skip heavy video files)
  useEffect(() => {
    if (Platform.OS === 'web' || viewMode !== 'deck') return;
    const uris: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const item = triage.queue[i];
      if (item && item.mediaType !== 'video' && typeof item.uri === 'string') {
        uris.push(item.uri);
      }
    }
    if (uris.length > 0) {
      void Image.prefetch(uris, 'disk');
    }
  }, [triage.queue, viewMode]);

  useEffect(() => {
    if (!toastText) return;
    const t = setTimeout(() => setToastText(null), 2600);
    return () => clearTimeout(t);
  }, [toastText]);

  const mergeArchivedKept = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    for (let i = 0; i < ids.length; i++) {
      archivedKeptSetRef.current.add(ids[i]);
    }
    setArchivedKeptCount(archivedKeptSetRef.current.size);
    void saveArchivedKeptIds(Array.from(archivedKeptSetRef.current));
  }, []);

  const handleOpenFolder = useCallback(
    async (scope: ScopeOption) => {
      mergeArchivedKept(triage.sessionKeptIds);
      setSelectedScopeId(scope.id);
      setTriage((prev) => ({
        ...prev,
        sessionKeptIds: [],
        lastKeptAsset: null,
      }));
      setViewMode('deck');
      await loadQueueForScope({
        scopeId: scope.id,
        order: sortOrder,
        filter: mediaFilter,
        demoMode: permissionState === 'demo',
        fallbackCount: scope.count,
      });
    },
    [
      loadQueueForScope,
      mediaFilter,
      mergeArchivedKept,
      permissionState,
      sortOrder,
      triage.sessionKeptIds,
    ],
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

  const handleBackToFolders = useCallback(() => {
    scopeRequestTokenRef.current++;
    setIsFetchingMore(false);
    mergeArchivedKept(triage.sessionKeptIds);
    setTriage((prev) => ({
      ...prev,
      sessionKeptIds: [],
      lastKeptAsset: null,
    }));
    setViewMode('folders');
    void refreshScopes(mediaFilter, permissionState === 'demo');
  }, [
    mediaFilter,
    mergeArchivedKept,
    permissionState,
    refreshScopes,
    triage.sessionKeptIds,
  ]);

  // Android hardware back in deck returns to Folder Browser cleanly
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (viewMode === 'deck') {
        handleBackToFolders();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [handleBackToFolders, settingsOpen, viewMode]);

  const handleToggleFolderDone = useCallback((folderId: string) => {
    if (!folderId || folderId === 'all') return;
    setDoneFolderIds((prev) => {
      const next = toggleDoneFolderId(prev, folderId);
      setToastText(
        next.includes(folderId) ? 'Folder marked as Done' : 'Folder reopened',
      );
      return next;
    });
  }, []);

  const handleMarkDoneAndGoBack = useCallback(() => {
    if (selectedScopeId !== 'all' && !doneFolderSet.has(selectedScopeId)) {
      setDoneFolderIds((prev) => toggleDoneFolderId(prev, selectedScopeId));
      setToastText('Folder marked as Done');
    }
    handleBackToFolders();
  }, [doneFolderSet, handleBackToFolders, selectedScopeId]);

  const handleSwipeComplete = useCallback(
    (action: TriageAction) => {
      const swipedAsset = topAssetRef.current;
      if (!swipedAsset) return;
      const swipedScopeId = activeScopeIdRef.current;

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(
          action === 'trash'
            ? Haptics.ImpactFeedbackStyle.Medium
            : Haptics.ImpactFeedbackStyle.Light,
        );
      }

      setTriage((prev) => swipeTopPhoto(prev, action));

      if (action === 'trash') {
        const isDemo = permissionState === 'demo';
        if (isDemo) {
          demoTrashedSetRef.current.add(swipedAsset.id);
        }
        void trashAsset(swipedAsset.id, isDemo)
          .then((res) => {
            if (res === 'trashed') {
              setToastText('Moved to Recycle Bin');
              void refreshScopes(mediaFilter, isDemo);
            } else if (res === 'cancelled') {
              if (isDemo) demoTrashedSetRef.current.delete(swipedAsset.id);
              setToastText('Cancelled — nothing moved to Recycle Bin');
              if (swipedScopeId === activeScopeIdRef.current) {
                setTriage((curr) => restoreCancelledTrash(curr, swipedAsset));
              }
            } else if (res === 'unsupported') {
              if (isDemo) demoTrashedSetRef.current.delete(swipedAsset.id);
              setToastText('Recycle Bin requires Android 11 or newer');
              if (swipedScopeId === activeScopeIdRef.current) {
                setTriage((curr) => restoreCancelledTrash(curr, swipedAsset));
              }
            } else {
              setToastText('Item already removed from device');
            }
          })
          .catch(() => {
            if (isDemo) demoTrashedSetRef.current.delete(swipedAsset.id);
            setToastText('Could not move item to Recycle Bin');
            if (swipedScopeId === activeScopeIdRef.current) {
              setTriage((curr) => restoreCancelledTrash(curr, swipedAsset));
            }
          });
      }
    },
    [mediaFilter, permissionState, refreshScopes],
  );

  // Only Keep can be undone; Trash has zero undo command anywhere in Flick.
  const handleUndoKeep = useCallback(() => {
    setTriage((prev) => undoLastKeep(prev));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || viewMode !== 'deck' || settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') cardRef.current?.triggerSwipe('trash');
      if (e.key === 'ArrowRight') cardRef.current?.triggerSwipe('keep');
      if (e.key.toLowerCase() === 'z' || e.key === 'Backspace') {
        handleUndoKeep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndoKeep, settingsOpen, viewMode]);

  const handleSortChange = async (nextOrder: SortOrder) => {
    mergeArchivedKept(triage.sessionKeptIds);
    setSortOrder(nextOrder);
    setTriage((prev) => ({
      ...prev,
      sessionKeptIds: [],
      lastKeptAsset: null,
    }));
    if (viewMode === 'deck') {
      await loadQueueForScope({
        scopeId: selectedScopeId,
        order: nextOrder,
        filter: mediaFilter,
        demoMode: permissionState === 'demo',
      });
    }
  };

  const handleMediaFilterChange = async (nextFilter: MediaFilter) => {
    mergeArchivedKept(triage.sessionKeptIds);
    setMediaFilter(nextFilter);
    setTriage((prev) => ({
      ...prev,
      sessionKeptIds: [],
      lastKeptAsset: null,
    }));
    await refreshScopes(nextFilter, permissionState === 'demo', false);
    if (viewMode === 'deck') {
      await loadQueueForScope({
        scopeId: selectedScopeId,
        order: sortOrder,
        filter: nextFilter,
        demoMode: permissionState === 'demo',
      });
    }
  };

  const handleResetKept = async () => {
    setSettingsOpen(false);
    archivedKeptSetRef.current.clear();
    setArchivedKeptCount(0);
    void saveArchivedKeptIds([]);
    setTriage((prev) => ({
      ...prev,
      sessionKeptIds: [],
      lastKeptAsset: null,
    }));
    await refreshScopes(mediaFilter, permissionState === 'demo');
    if (viewMode === 'deck') {
      await loadQueueForScope({
        scopeId: selectedScopeId,
        order: sortOrder,
        filter: mediaFilter,
        demoMode: permissionState === 'demo',
      });
    }
    setToastText('Previously kept items restored to folders');
  };

  const handlePlayVideo = useCallback((asset: PhotoAsset) => {
    if (typeof asset.uri !== 'string') return;
    void openMediaExternally(asset.uri, asset.mediaType ?? 'video');
  }, []);

  const handlePressTrash = useCallback(() => {
    cardRef.current?.triggerSwipe('trash');
  }, []);

  const handlePressKeep = useCallback(() => {
    cardRef.current?.triggerSwipe('keep');
  }, []);

  const allScopes =
    customFolders.length === 0
      ? scopes
      : [
          ...scopes.slice(0, 1),
          ...customFolders,
          ...scopes.slice(1).filter((s) => !customFolders.some((c) => c.id === s.id)),
        ];

  const activeScope = allScopes.find((s) => s.id === selectedScopeId) ?? {
    id: selectedScopeId,
    title: 'Selected Folder',
    count: folderTotalCount,
  };

  const progressDenom = Math.max(
    1,
    Math.max(folderTotalCount, triage.folderReviewedCount + triage.queue.length),
  );
  const progressRatio = Math.min(1, triage.folderReviewedCount / progressDenom);
  const topAsset = triage.queue[0];
  const nextAsset = triage.queue[1];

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
                : 'Flick reads photos & videos directly on your phone. Left swipe sends items immediately to Android Recycle Bin — restore or empty them there anytime.'}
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
            canBrowseSystemFolder={
              permissionState === 'granted' && isFlickTrashAvailable
            }
            scopes={allScopes}
            selectedScopeId={selectedScopeId}
            doneFolderIds={doneFolderSet}
            onSelectFolder={(scope) => void handleOpenFolder(scope)}
            onToggleFolderDone={handleToggleFolderDone}
            onBrowseSystemFolder={() => void handleBrowseSystemFolder()}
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
                {selectedScopeId !== 'all' ? (
                  <Pressable
                    onPress={() => handleToggleFolderDone(selectedScopeId)}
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
                        ? 'Unmark folder as done'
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
                {triage.folderTrashedCount} TRASHED · {triage.folderKeptCount} KEPT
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
                      folderTotalCount === 0 && triage.folderReviewedCount === 0
                        ? 'folder-open-outline'
                        : 'checkmark-done'
                    }
                    size={38}
                    color={
                      folderTotalCount === 0 && triage.folderReviewedCount === 0
                        ? palette.inkMuted
                        : palette.onKeep
                    }
                  />
                  <Text style={[styles.stateTitle, { color: palette.ink }]}>
                    {folderTotalCount === 0 && triage.folderReviewedCount === 0
                      ? 'No Gallery Media Here'
                      : 'Folder Cleared'}
                  </Text>
                  <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
                    {folderTotalCount === 0 && triage.folderReviewedCount === 0
                      ? 'Only Android-indexed photos & videos can be sent to Recycle Bin. Try another folder or check Media Type in Settings.'
                      : `Kept ${triage.totalKeptCount.toLocaleString()} · Sent ${triage.totalTrashedCount.toLocaleString()} to Recycle Bin across this device.`}
                  </Text>
                  {selectedScopeId !== 'all' && !doneFolderSet.has(selectedScopeId) ? (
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
                    style={
                      selectedScopeId !== 'all' && !doneFolderSet.has(selectedScopeId)
                        ? [
                            styles.ghostPill,
                            {
                              backgroundColor: palette.surfaceTonal,
                              borderColor: palette.outline,
                            },
                          ]
                        : [styles.actionPill, { backgroundColor: palette.accent }]
                    }
                  >
                    <Text
                      style={
                        selectedScopeId !== 'all' && !doneFolderSet.has(selectedScopeId)
                          ? [styles.ghostPillText, { color: palette.ink }]
                          : [styles.actionPillText, { color: palette.onAccent }]
                      }
                    >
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
                accessibilityLabel="Send item to Recycle Bin"
              >
                <Ionicons name="trash-outline" size={20} color={palette.onToss} />
                <Text style={[styles.dockActionText, { color: palette.onToss }]}>
                  Trash
                </Text>
              </Pressable>

              {triage.lastKeptAsset ? (
                <Pressable
                  onPress={handleUndoKeep}
                  style={[
                    styles.undoKeepBtn,
                    {
                      backgroundColor: palette.surfaceTonal,
                      borderColor: palette.outline,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Undo last keep"
                >
                  <Ionicons name="arrow-undo" size={18} color={palette.ink} />
                </Pressable>
              ) : null}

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

        <SettingsSheet
          visible={settingsOpen}
          palette={palette}
          sortOrder={sortOrder}
          mediaFilter={mediaFilter}
          themePreference={themePreference}
          keptCount={archivedKeptCount + triage.sessionKeptIds.length}
          canManageMediaSilently={manageMediaAllowed}
          supportsManageMedia={
            Platform.OS === 'android' && isFlickTrashAvailable
          }
          onSelectSort={(order) => void handleSortChange(order)}
          onSelectMediaFilter={(filter) => void handleMediaFilterChange(filter)}
          onSelectTheme={(pref) => setThemePreference(pref)}
          onOpenManageMediaSettings={() => void openManageMediaSettings()}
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
    gap: 6,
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
    gap: SPACING.sm,
    flexShrink: 0,
  },
  doneChip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
