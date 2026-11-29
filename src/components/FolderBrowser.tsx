import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ContactSheetPalette, RADII, SPACING, TOUCH_MIN } from '../theme';
import { ScopeOption } from '../triageEngine';

interface FolderBrowserProps {
  palette: ContactSheetPalette;
  isDemoMode: boolean;
  isLimitedAccess?: boolean;
  canBrowseSystemFolder: boolean;
  scopes: ScopeOption[];
  selectedScopeId: string;
  doneFolderIds?: ReadonlySet<string>;
  bucketCount: number;
  refreshing?: boolean;
  onRefresh?: () => void;
  onSelectFolder: (scope: ScopeOption) => void;
  onToggleFolderDone: (folderId: string) => void;
  onBrowseSystemFolder: () => void;
  onManageLimitedAccess?: () => void;
  onRequestRealLibrary?: () => void;
  onOpenBucket: () => void;
  onOpenSettings: () => void;
}

type FolderListItem =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'folder'; key: string; scope: ScopeOption; isDone: boolean };

function formatBreakdown(scope: ScopeOption): string {
  const parts: string[] = [];
  if (typeof scope.photoCount === 'number' && scope.photoCount > 0) {
    parts.push(`${scope.photoCount.toLocaleString()} photos`);
  }
  if (typeof scope.videoCount === 'number' && scope.videoCount > 0) {
    parts.push(`${scope.videoCount.toLocaleString()} videos`);
  }
  if (parts.length > 0 && scope.relativePath) {
    return `${scope.relativePath} · ${parts.join(' · ')}`;
  }
  if (scope.relativePath && scope.count === 0) {
    return `${scope.relativePath} · Empty`;
  }
  if (scope.relativePath) return scope.relativePath;
  if (parts.length > 0) return parts.join(' · ');
  return `${scope.count.toLocaleString()} items`;
}

export function FolderBrowser({
  palette,
  isDemoMode,
  isLimitedAccess = false,
  canBrowseSystemFolder,
  scopes,
  selectedScopeId,
  doneFolderIds,
  bucketCount,
  refreshing = false,
  onRefresh,
  onSelectFolder,
  onToggleFolderDone,
  onBrowseSystemFolder,
  onManageLimitedAccess,
  onRequestRealLibrary,
  onOpenBucket,
  onOpenSettings,
}: FolderBrowserProps) {
  const [query, setQuery] = useState('');

  const listItems = useMemo<FolderListItem[]>(() => {
    const q = query.trim().toLowerCase();
    const filtered = !q
      ? scopes
      : scopes.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            (s.relativePath && s.relativePath.toLowerCase().includes(q)),
        );

    const activeItems: FolderListItem[] = [];
    const doneItems: FolderListItem[] = [];

    for (const scope of filtered) {
      const isDone = scope.id !== 'all' && Boolean(doneFolderIds?.has(scope.id));
      const entry: FolderListItem = {
        kind: 'folder',
        key: scope.id,
        scope,
        isDone,
      };
      if (isDone) {
        doneItems.push(entry);
      } else {
        activeItems.push(entry);
      }
    }

    if (doneItems.length === 0) return activeItems;
    return [
      ...activeItems,
      { kind: 'header', key: '__done_header__', title: `Done (${doneItems.length})` },
      ...doneItems,
    ];
  }, [doneFolderIds, query, scopes]);

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <View style={styles.brandGroup}>
          <Text style={[styles.brand, { color: palette.ink }]}>Flick</Text>
          {isDemoMode ? (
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

        <View style={styles.topActions}>
          <Pressable
            onPress={onOpenBucket}
            style={[
              styles.bucketBtn,
              {
                backgroundColor:
                  bucketCount > 0 ? palette.tossContainer : palette.surfaceTonal,
                borderColor: bucketCount > 0 ? palette.toss : palette.outline,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Open trash bucket with ${bucketCount} items`}
          >
            <Ionicons
              name="trash-outline"
              size={18}
              color={bucketCount > 0 ? palette.onToss : palette.inkMuted}
            />
            <Text
              style={[
                styles.bucketBtnText,
                { color: bucketCount > 0 ? palette.onToss : palette.inkMuted },
              ]}
            >
              {bucketCount > 0 ? bucketCount.toLocaleString() : 'Bin'}
            </Text>
          </Pressable>

          <Pressable
            onPress={onOpenSettings}
            style={[
              styles.iconButton,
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

      <Text style={[styles.subtitle, { color: palette.inkMuted }]}>
        Choose a folder to clean. Left swipe adds items to your Trash Bucket — tap the top Bin anytime to move all to Android Recycle Bin.
      </Text>

      {isDemoMode && Platform.OS !== 'web' && onRequestRealLibrary ? (
        <Pressable
          onPress={onRequestRealLibrary}
          style={[
            styles.noticeBanner,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.outline,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Grant real gallery access instead of sample folders"
        >
          <Ionicons name="images-outline" size={18} color={palette.ink} />
          <Text style={[styles.noticeText, { color: palette.ink }]}>
            Previewing sample folders. Tap to open your real device gallery.
          </Text>
          <Ionicons name="chevron-forward" size={16} color={palette.inkMuted} />
        </Pressable>
      ) : isLimitedAccess && onManageLimitedAccess ? (
        <Pressable
          onPress={onManageLimitedAccess}
          style={[
            styles.noticeBanner,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.outline,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Manage selected photos and videos access"
        >
          <Ionicons name="shield-checkmark-outline" size={18} color={palette.ink} />
          <Text style={[styles.noticeText, { color: palette.ink }]}>
            Limited gallery access active — tap to allow more photos & videos.
          </Text>
          <Ionicons name="chevron-forward" size={16} color={palette.inkMuted} />
        </Pressable>
      ) : null}

      {Platform.OS === 'android' && canBrowseSystemFolder ? (
        <Pressable
          onPress={onBrowseSystemFolder}
          style={[
            styles.browseCard,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.accent,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Browse any folder on phone storage"
        >
          <View
            style={[
              styles.browseIconWrap,
              { backgroundColor: palette.surfaceTonal },
            ]}
          >
            <Ionicons name="folder-open-outline" size={22} color={palette.ink} />
          </View>
          <View style={styles.browseCopy}>
            <Text style={[styles.browseTitle, { color: palette.ink }]}>
              Browse Phone Folder...
            </Text>
            <Text style={[styles.browseHint, { color: palette.inkMuted }]}>
              Pick any directory from Internal Storage or SD card
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.inkMuted} />
        </Pressable>
      ) : null}

      <View
        style={[
          styles.searchBox,
          {
            backgroundColor: palette.surface,
            borderColor: palette.outline,
          },
        ]}
      >
        <Ionicons name="search-outline" size={18} color={palette.inkMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search folders (Camera, WhatsApp, Download...)"
          placeholderTextColor={palette.inkSubtle}
          style={[styles.searchInput, { color: palette.ink }]}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear folder search"
          >
            <Ionicons name="close-circle" size={18} color={palette.inkMuted} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={listItems}
        keyExtractor={(item) => item.key}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={palette.ink}
            />
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: palette.inkMuted }]}>
              {query.trim()
                ? `No folders match "${query.trim()}".`
                : 'No media folders found on this device.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          if (item.kind === 'header') {
            return (
              <Text style={[styles.sectionLabel, { color: palette.inkMuted }]}>
                {item.title}
              </Text>
            );
          }

          const { scope, isDone } = item;
          const isCurrent = scope.id === selectedScopeId;
          const isAll = scope.id === 'all';

          return (
            <View
              style={[
                styles.folderRow,
                {
                  backgroundColor: isCurrent
                    ? palette.surfaceTonal
                    : palette.surfaceElevated,
                  borderColor: isCurrent ? palette.accent : palette.outline,
                  opacity: isDone ? 0.78 : 1,
                },
              ]}
            >
              <Pressable
                onPress={() => onSelectFolder(scope)}
                style={styles.folderOpenArea}
                accessibilityRole="button"
                accessibilityLabel={`Open ${scope.title}, ${scope.count} items`}
              >
                <View
                  style={[
                    styles.folderIcon,
                    { backgroundColor: palette.surfaceTonal },
                  ]}
                >
                  <Ionicons
                    name={isAll ? 'images-outline' : 'folder-outline'}
                    size={20}
                    color={isDone ? palette.onKeep : palette.ink}
                  />
                </View>

                <View style={styles.folderTextCol}>
                  <Text
                    numberOfLines={1}
                    style={[styles.folderTitle, { color: palette.ink }]}
                  >
                    {scope.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.folderMeta, { color: palette.inkMuted }]}
                  >
                    {formatBreakdown(scope)}
                  </Text>
                </View>

                <Text style={[styles.folderCount, { color: palette.ink }]}>
                  {scope.count.toLocaleString()}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={palette.inkMuted}
                />
              </Pressable>

              {!isAll ? (
                <Pressable
                  onPress={() => onToggleFolderDone(scope.id)}
                  style={[
                    styles.doneToggleBtn,
                    {
                      borderLeftColor: palette.outline,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isDone
                      ? `Unmark ${scope.title} as done`
                      : `Mark ${scope.title} as done`
                  }
                >
                  <Ionicons
                    name={isDone ? 'checkmark-circle' : 'checkmark-circle-outline'}
                    size={22}
                    color={isDone ? palette.onKeep : palette.inkMuted}
                  />
                </Pressable>
              ) : null}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    gap: SPACING.md,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  bucketBtn: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bucketBtnText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  iconButton: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  noticeBanner: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  browseCard: {
    minHeight: 64,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  browseIconWrap: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  browseCopy: {
    flex: 1,
    gap: 2,
  },
  browseTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  browseHint: {
    fontSize: 12,
  },
  searchBox: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
  listContent: {
    gap: SPACING.sm,
    paddingBottom: SPACING.lg,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginTop: SPACING.sm,
    marginBottom: 2,
  },
  folderRow: {
    minHeight: 62,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  folderOpenArea: {
    flex: 1,
    minHeight: 62,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  folderIcon: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderTextCol: {
    flex: 1,
    gap: 2,
  },
  folderTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  folderMeta: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  folderCount: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  doneToggleBtn: {
    width: TOUCH_MIN,
    alignSelf: 'stretch',
    borderLeftWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
