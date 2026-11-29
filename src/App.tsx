import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ScopeSheet } from './components/ScopeSheet';
import { SwipeCard, SwipeCardHandle } from './components/SwipeCard';
import {
  fetchUntriagedPage,
  getDemoAssets,
  getDemoScopes,
  loadProgress,
  loadScopes,
  requestGalleryPermission,
  saveArchivedKeptIds,
  saveSessionMeta,
  trashAsset,
} from './galleryService';
import { getPalette, RADII, SPACING, ThemePreference, TOUCH_MIN } from './theme';
import {
  appendUniqueAssets,
  createInitialTriageState,
  formatFrameCounter,
  formatFrameTag,
  getEffectiveBatchSize,
  ScopeOption,
  SortOrder,
  swipeTopPhoto,
  TriageAction,
  TriageState,
  undoLastSwipe,
} from './triageEngine';

function FlickMain() {
  const systemScheme = useColorScheme();
  const [themePreference, setThemePreference] = useState<ThemePreference>('system');
  const palette = getPalette(systemScheme, themePreference);

  const [permissionState, setPermissionState] = useState<
    'loading' | 'granted' | 'denied' | 'demo'
  >('loading');
  const [scopes, setScopes] = useState<ScopeOption[]>([]);
  const [selectedScopeId, setSelectedScopeId] = useState('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [triage, setTriage] = useState<TriageState>(() =>
    createInitialTriageState(),
  );
  const [archivedKeptCount, setArchivedKeptCount] = useState(0);
  const [hasMoreAssets, setHasMoreAssets] = useState(false);
  const [endCursor, setEndCursor] = useState<string | undefined>(undefined);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [scopeSheetOpen, setScopeSheetOpen] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  const cardRef = useRef<SwipeCardHandle>(null);
  const archivedKeptSetRef = useRef<Set<string>>(new Set());

  const persistMetaNow = useCallback(
    (snapshot: {
      sessionKeptIds: string[];
      totalKeptCount: number;
      totalTrashedCount: number;
      batchSize: number;
      sortOrder: SortOrder;
      themePreference: ThemePreference;
    }) => saveSessionMeta(snapshot),
    [],
  );

  const loadQueueForScope = useCallback(
    async (params: {
      scopeId: string;
      order: SortOrder;
      demoMode: boolean;
      extraSkipIds?: string[];
    }) => {
      let skip: ReadonlySet<string> = archivedKeptSetRef.current;
      if (params.extraSkipIds && params.extraSkipIds.length > 0) {
        const merged = new Set(archivedKeptSetRef.current);
        for (let i = 0; i < params.extraSkipIds.length; i++) {
          merged.add(params.extraSkipIds[i]);
        }
        skip = merged;
      }
      if (params.demoMode) {
        const demoAssets = getDemoAssets(params.scopeId, params.order, skip);
        setTriage((prev) => ({ ...prev, queue: demoAssets }));
        setHasMoreAssets(false);
        setEndCursor(undefined);
        return;
      }

      setIsFetchingMore(true);
      try {
        const page = await fetchUntriagedPage({
          scopeId: params.scopeId,
          sortOrder: params.order,
          skipIds: skip,
          targetCount: 8,
        });
        setTriage((prev) => ({ ...prev, queue: page.assets }));
        setHasMoreAssets(page.hasNextPage);
        setEndCursor(page.endCursor);
      } finally {
        setIsFetchingMore(false);
      }
    },
    [],
  );

  const bootstrap = useCallback(
    async (forceDemo = false) => {
      const progress = await loadProgress();
      archivedKeptSetRef.current = new Set(progress.archivedKeptIds);
      setArchivedKeptCount(archivedKeptSetRef.current.size);
      setSortOrder(progress.sortOrder);
      setThemePreference(progress.themePreference);
      setTriage({
        ...createInitialTriageState(
          progress.totalKeptCount,
          progress.totalTrashedCount,
          progress.batchSize,
        ),
        sessionKeptIds: progress.sessionKeptIds,
      });

      if (forceDemo || Platform.OS === 'web') {
        setScopes(getDemoScopes());
        setPermissionState('demo');
        await loadQueueForScope({
          scopeId: 'all',
          order: progress.sortOrder,
          demoMode: true,
          extraSkipIds: progress.sessionKeptIds,
        });
        return;
      }

      const perm = await requestGalleryPermission();
      if (perm !== 'granted') {
        setPermissionState('denied');
        return;
      }

      setPermissionState('granted');
      const scopeRes = await loadScopes();
      setScopes(scopeRes.scopes);
      await loadQueueForScope({
        scopeId: 'all',
        order: progress.sortOrder,
        demoMode: false,
        extraSkipIds: progress.sessionKeptIds,
      });
    },
    [loadQueueForScope],
  );

  useEffect(() => {
    void bootstrap(false);
  }, [bootstrap]);

  const latestSnapshotRef = useRef({
    sessionKeptIds: triage.sessionKeptIds,
    totalKeptCount: triage.totalKeptCount,
    totalTrashedCount: triage.totalTrashedCount,
    batchSize: triage.batchSize,
    sortOrder,
    themePreference,
  });
  latestSnapshotRef.current = {
    sessionKeptIds: triage.sessionKeptIds,
    totalKeptCount: triage.totalKeptCount,
    totalTrashedCount: triage.totalTrashedCount,
    batchSize: triage.batchSize,
    sortOrder,
    themePreference,
  };

  // Debounced metadata persistence
  useEffect(() => {
    if (permissionState === 'loading') return;
    const timer = setTimeout(() => {
      void persistMetaNow(latestSnapshotRef.current);
    }, 800);
    return () => clearTimeout(timer);
  }, [
    permissionState,
    persistMetaNow,
    sortOrder,
    themePreference,
    triage.batchSize,
    triage.sessionKeptIds,
    triage.totalTrashedCount,
    triage.totalKeptCount,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (
        permissionState !== 'loading' &&
        (nextState === 'background' || nextState === 'inactive')
      ) {
        void persistMetaNow(latestSnapshotRef.current);
      }
    });
    return () => sub.remove();
  }, [permissionState, persistMetaNow]);

  // Prefetch next MediaStore page when queue runs low
  useEffect(() => {
    if (
      permissionState !== 'granted' ||
      !hasMoreAssets ||
      isFetchingMore ||
      triage.queue.length > 24
    ) {
      return;
    }

    let cancelled = false;
    setIsFetchingMore(true);

    const excluded = new Set(archivedKeptSetRef.current);
    for (let i = 0; i < triage.sessionKeptIds.length; i++) {
      excluded.add(triage.sessionKeptIds[i]);
    }

    void fetchUntriagedPage({
      scopeId: selectedScopeId,
      sortOrder,
      after: endCursor,
      targetCount: 60,
      skipIds: excluded,
    }).then((page) => {
      if (cancelled) return;
      setTriage((prev) => ({
        ...prev,
        queue: appendUniqueAssets(prev.queue, page.assets, excluded),
      }));
      setHasMoreAssets(page.hasNextPage);
      setEndCursor(page.endCursor);
      setIsFetchingMore(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    endCursor,
    hasMoreAssets,
    isFetchingMore,
    permissionState,
    selectedScopeId,
    sortOrder,
    triage.queue.length,
    triage.sessionKeptIds,
  ]);

  // Disk-prefetch next 3 photos
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const uris: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const uri = triage.queue[i]?.uri;
      if (typeof uri === 'string') uris.push(uri);
    }
    if (uris.length > 0) {
      void Image.prefetch(uris, 'disk');
    }
  }, [triage.queue]);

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

  const handleSwipeComplete = useCallback(
    (action: TriageAction) => {
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(
          action === 'trash'
            ? Haptics.ImpactFeedbackStyle.Medium
            : Haptics.ImpactFeedbackStyle.Light,
        );
      }

      setTriage((prev) => {
        const topAsset = prev.queue[0];
        if (!topAsset) return prev;

        if (action === 'trash') {
          // Fire-and-forget: trash immediately, show snackbar
          void trashAsset(topAsset.id, permissionState === 'demo').then((ok) => {
            if (!ok) {
              setToastText('Trash cancelled — photo restored');
              setTriage((s) => ({
                ...s,
                queue: [topAsset, ...s.queue],
                history: s.history.slice(0, -1),
                batchReviewedCount: Math.max(0, s.batchReviewedCount - 1),
                totalTrashedCount: Math.max(0, s.totalTrashedCount - 1),
              }));
            } else {
              setToastText('Moved to Trash');
              if (permissionState === 'granted') {
                void loadScopes().then((res) => setScopes(res.scopes));
              }
            }
          });
        }

        return swipeTopPhoto(prev, action);
      });
    },
    [permissionState],
  );

  const handleUndo = useCallback(() => {
    setTriage((prev) => {
      const last = prev.history[prev.history.length - 1];
      if (!last) return prev;
      // For trash undo: photo comes back to queue (already trashed on device,
      // but we show it again so user can re-decide or accept it's gone)
      if (last.action === 'trash') {
        setToastText('Note: photo may still be in device Trash');
      }
      return undoLastSwipe(prev);
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || scopeSheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') cardRef.current?.triggerSwipe('trash');
      if (e.key === 'ArrowRight') cardRef.current?.triggerSwipe('keep');
      if (e.key.toLowerCase() === 'z' || e.key === 'Backspace') handleUndo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, scopeSheetOpen]);

  const handleScopeChange = async (nextScopeId: string) => {
    mergeArchivedKept(triage.sessionKeptIds);
    setSelectedScopeId(nextScopeId);
    setTriage((prev) => ({
      ...prev,
      batchReviewedCount: 0,
      sessionKeptIds: [],
      history: [],
    }));
    await loadQueueForScope({
      scopeId: nextScopeId,
      order: sortOrder,
      demoMode: permissionState === 'demo',
    });
  };

  const handleSortChange = async (nextOrder: SortOrder) => {
    mergeArchivedKept(triage.sessionKeptIds);
    setSortOrder(nextOrder);
    setTriage((prev) => ({
      ...prev,
      batchReviewedCount: 0,
      sessionKeptIds: [],
      history: [],
    }));
    await loadQueueForScope({
      scopeId: selectedScopeId,
      order: nextOrder,
      demoMode: permissionState === 'demo',
    });
  };

  const handleResetKept = async () => {
    setScopeSheetOpen(false);
    archivedKeptSetRef.current.clear();
    setArchivedKeptCount(0);
    void saveArchivedKeptIds([]);
    setTriage((prev) => ({
      ...prev,
      batchNumber: 1,
      batchReviewedCount: 0,
      sessionKeptIds: [],
      history: [],
    }));
    await loadQueueForScope({
      scopeId: selectedScopeId,
      order: sortOrder,
      demoMode: permissionState === 'demo',
    });
    setToastText('Previously kept photos restored to queue');
  };

  const handlePressToss = useCallback(() => {
    cardRef.current?.triggerSwipe('trash');
  }, []);

  const handlePressKeep = useCallback(() => {
    cardRef.current?.triggerSwipe('keep');
  }, []);

  const handleOpenScope = useCallback(() => setScopeSheetOpen(true), []);

  const activeScope = scopes.find((s) => s.id === selectedScopeId) ?? {
    id: 'all',
    title: 'All Photos',
    count: triage.queue.length,
  };
  const effectiveBatchSize = getEffectiveBatchSize(triage, hasMoreAssets);
  const progressRatio = Math.min(
    1,
    triage.batchReviewedCount / Math.max(1, effectiveBatchSize),
  );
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
              Loading contact sheet...
            </Text>
          </View>
        ) : permissionState === 'denied' ? (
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
              <Ionicons name="images-outline" size={32} color={palette.ink} />
            </View>
            <Text style={[styles.stateTitle, { color: palette.ink }]}>
              Open Your Photo Roll
            </Text>
            <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
              Flick reads your local gallery directly on your phone. Nothing is
              uploaded. Left swipe sends a photo to Android Trash — you can
              recover it from your device gallery within 30 days.
            </Text>
            <Pressable
              onPress={() => void bootstrap(false)}
              style={[styles.actionPill, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.actionPillText, { color: palette.onAccent }]}>
                Grant Gallery Access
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
                Try Sample Roll
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.deckShell}>
            <View style={styles.topBar}>
              <View style={styles.brandGroup}>
                <Text style={[styles.brand, { color: palette.ink }]}>Flick</Text>
                {permissionState === 'demo' ? (
                  <View
                    style={[
                      styles.demoTag,
                      {
                        backgroundColor: palette.surfaceTonal,
                        borderColor: palette.outline,
                      },
                    ]}
                  >
                    <Text style={[styles.demoTagText, { color: palette.inkMuted }]}>
                      SAMPLE
                    </Text>
                  </View>
                ) : null}
              </View>

              <Pressable
                onPress={handleOpenScope}
                style={[
                  styles.scopeChip,
                  {
                    backgroundColor: palette.surfaceTonal,
                    borderColor: palette.outline,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Change album scope or sort order"
              >
                <Text
                  numberOfLines={1}
                  style={[styles.scopeChipText, { color: palette.ink }]}
                >
                  {activeScope.title} · {activeScope.count.toLocaleString()}
                </Text>
                <Ionicons name="chevron-down" size={16} color={palette.inkMuted} />
              </Pressable>
            </View>

            <View style={styles.rollStrip}>
              <Text style={[styles.rollLabel, { color: palette.inkMuted }]}>
                {formatFrameCounter(triage.batchReviewedCount, effectiveBatchSize)}
              </Text>
              <Text style={[styles.rollLabel, { color: palette.inkMuted }]}>
                ROLL {String(triage.batchNumber).padStart(2, '0')}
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
                  frameTag={formatFrameTag(triage.batchReviewedCount)}
                  palette={palette}
                  onSwipe={handleSwipeComplete}
                />
              ) : isFetchingMore ? (
                <View style={styles.centerState}>
                  <ActivityIndicator size="large" color={palette.ink} />
                  <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
                    Loading next roll...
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
                  <Ionicons name="film-outline" size={38} color={palette.onKeep} />
                  <Text style={[styles.stateTitle, { color: palette.ink }]}>
                    Roll Complete
                  </Text>
                  <Text style={[styles.stateBody, { color: palette.inkMuted }]}>
                    Kept {triage.totalKeptCount.toLocaleString()} · Trashed{' '}
                    {triage.totalTrashedCount.toLocaleString()} across this device.
                  </Text>
                  <Pressable
                    onPress={() => setScopeSheetOpen(true)}
                    style={[styles.actionPill, { backgroundColor: palette.accent }]}
                  >
                    <Text
                      style={[styles.actionPillText, { color: palette.onAccent }]}
                    >
                      Switch Album or Reset
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>

            <View style={styles.dock}>
              <Pressable
                disabled={!topAsset}
                onPress={handlePressToss}
                style={[
                  styles.dockActionBtn,
                  {
                    backgroundColor: palette.tossContainer,
                    borderColor: palette.toss,
                    opacity: topAsset ? 1 : 0.4,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Send photo to Trash"
              >
                <Ionicons name="trash-outline" size={20} color={palette.onToss} />
                <Text style={[styles.dockActionText, { color: palette.onToss }]}>
                  Trash
                </Text>
              </Pressable>

              <Pressable
                disabled={triage.history.length === 0}
                onPress={handleUndo}
                style={[
                  styles.undoBtn,
                  {
                    backgroundColor: palette.surfaceTonal,
                    borderColor: palette.outline,
                    opacity: triage.history.length > 0 ? 1 : 0.38,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Undo last swipe"
              >
                <Ionicons name="arrow-undo" size={20} color={palette.ink} />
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
                accessibilityLabel="Keep photo"
              >
                <Ionicons name="checkmark" size={20} color={palette.onKeep} />
                <Text style={[styles.dockActionText, { color: palette.onKeep }]}>
                  Keep
                </Text>
              </Pressable>
            </View>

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

            <ScopeSheet
              visible={scopeSheetOpen}
              palette={palette}
              scopes={scopes}
              selectedScopeId={selectedScopeId}
              sortOrder={sortOrder}
              batchSize={triage.batchSize}
              themePreference={themePreference}
              keptCount={archivedKeptCount + triage.sessionKeptIds.length}
              onSelectScope={(id) => void handleScopeChange(id)}
              onSelectSort={(order) => void handleSortChange(order)}
              onSelectBatchSize={(size) =>
                setTriage((prev) => ({ ...prev, batchSize: size }))
              }
              onSelectTheme={(pref) => setThemePreference(pref)}
              onResetKeptHistory={() => void handleResetKept()}
              onClose={() => setScopeSheetOpen(false)}
            />
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <FlickMain />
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
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  brand: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  demoTag: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  demoTagText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  scopeChip: {
    minHeight: TOUCH_MIN,
    maxWidth: '64%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  scopeChipText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rollStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rollLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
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
  undoBtn: {
    width: 56,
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
    bottom: 78,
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
