import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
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
  canBrowseSystemFolder: boolean;
  scopes: ScopeOption[];
  selectedScopeId: string;
  onSelectFolder: (scope: ScopeOption) => void;
  onBrowseSystemFolder: () => void;
  onOpenSettings: () => void;
}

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
  if (scope.relativePath) return scope.relativePath;
  if (parts.length > 0) return parts.join(' · ');
  return `${scope.count.toLocaleString()} items`;
}

export function FolderBrowser({
  palette,
  isDemoMode,
  canBrowseSystemFolder,
  scopes,
  selectedScopeId,
  onSelectFolder,
  onBrowseSystemFolder,
  onOpenSettings,
}: FolderBrowserProps) {
  const [query, setQuery] = useState('');

  const filteredScopes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return scopes;
    return scopes.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.relativePath && s.relativePath.toLowerCase().includes(q)),
    );
  }, [query, scopes]);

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

      <Text style={[styles.subtitle, { color: palette.inkMuted }]}>
        Choose a folder to clean. Left swipe moves photos & videos straight to your Android Recycle Bin.
      </Text>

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
        data={filteredScopes}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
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
          const isCurrent = item.id === selectedScopeId;
          const isAll = item.id === 'all';
          return (
            <Pressable
              onPress={() => onSelectFolder(item)}
              style={[
                styles.folderRow,
                {
                  backgroundColor: isCurrent
                    ? palette.surfaceTonal
                    : palette.surfaceElevated,
                  borderColor: isCurrent ? palette.accent : palette.outline,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.title}, ${item.count} items`}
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
                  color={palette.ink}
                />
              </View>

              <View style={styles.folderTextCol}>
                <Text
                  numberOfLines={1}
                  style={[styles.folderTitle, { color: palette.ink }]}
                >
                  {item.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.folderMeta, { color: palette.inkMuted }]}
                >
                  {formatBreakdown(item)}
                </Text>
              </View>

              <View style={styles.folderRight}>
                <Text style={[styles.folderCount, { color: palette.ink }]}>
                  {item.count.toLocaleString()}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={palette.inkMuted}
                />
              </View>
            </Pressable>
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
    minHeight: 44,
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
  folderRow: {
    minHeight: 62,
    borderRadius: RADII.md,
    borderWidth: 1,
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
  folderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  folderCount: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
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
