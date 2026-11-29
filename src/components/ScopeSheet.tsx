import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ContactSheetPalette, RADII, SPACING, ThemePreference, TOUCH_MIN } from '../theme';
import {
  BATCH_SIZE_OPTIONS,
  ScopeOption,
  SortOrder,
} from '../triageEngine';

interface ScopeSheetProps {
  visible: boolean;
  palette: ContactSheetPalette;
  scopes: ScopeOption[];
  selectedScopeId: string;
  sortOrder: SortOrder;
  batchSize: number;
  themePreference: ThemePreference;
  keptCount: number;
  onSelectScope: (scopeId: string) => void;
  onSelectSort: (sort: SortOrder) => void;
  onSelectBatchSize: (size: number) => void;
  onSelectTheme: (pref: ThemePreference) => void;
  onResetKeptHistory: () => void;
  onClose: () => void;
}

export function ScopeSheet({
  visible,
  palette,
  scopes,
  selectedScopeId,
  sortOrder,
  batchSize,
  themePreference,
  keptCount,
  onSelectScope,
  onSelectSort,
  onSelectBatchSize,
  onSelectTheme,
  onResetKeptHistory,
  onClose,
}: ScopeSheetProps) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: palette.scrim }]}>
        <Pressable style={styles.dismissArea} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.outline,
              paddingBottom: Math.max(SPACING.xl, insets.bottom + SPACING.md),
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: palette.ink }]}>
              Roll Settings
            </Text>
            <Pressable
              onPress={onClose}
              style={[styles.closeButton, { backgroundColor: palette.surfaceTonal }]}
              accessibilityRole="button"
              accessibilityLabel="Close roll settings"
            >
              <Ionicons name="close" size={20} color={palette.ink} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetContent}
          >
            <Text style={[styles.sectionLabel, { color: palette.inkMuted }]}>
              Order
            </Text>
            <View style={styles.chipRow}>
              {(['newest', 'oldest'] as const).map((order) => {
                const active = sortOrder === order;
                return (
                  <Pressable
                    key={order}
                    onPress={() => onSelectSort(order)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? palette.accent
                          : palette.surfaceTonal,
                        borderColor: active ? palette.accent : palette.outline,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? palette.onAccent : palette.ink },
                      ]}
                    >
                      {order === 'newest' ? 'Newest First' : 'Oldest First'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, { color: palette.inkMuted }]}>
              Batch Size
            </Text>
            <View style={styles.chipRow}>
              {BATCH_SIZE_OPTIONS.map((size) => {
                const active = batchSize === size;
                return (
                  <Pressable
                    key={size}
                    onPress={() => onSelectBatchSize(size)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? palette.accent
                          : palette.surfaceTonal,
                        borderColor: active ? palette.accent : palette.outline,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? palette.onAccent : palette.ink },
                      ]}
                    >
                      {size} photos
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, { color: palette.inkMuted }]}>
              Appearance
            </Text>
            <View style={styles.chipRow}>
              {(
                [
                  ['dark', 'Darkroom'],
                  ['light', 'Daylight'],
                  ['system', 'System'],
                ] as const
              ).map(([pref, label]) => {
                const active = themePreference === pref;
                return (
                  <Pressable
                    key={pref}
                    onPress={() => onSelectTheme(pref)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? palette.accent
                          : palette.surfaceTonal,
                        borderColor: active ? palette.accent : palette.outline,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? palette.onAccent : palette.ink },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, { color: palette.inkMuted }]}>
              Album Scope
            </Text>
            <View style={styles.albumList}>
              {scopes.map((scope) => {
                const active = selectedScopeId === scope.id;
                return (
                  <Pressable
                    key={scope.id}
                    onPress={() => {
                      onSelectScope(scope.id);
                      onClose();
                    }}
                    style={[
                      styles.albumRow,
                      {
                        backgroundColor: active
                          ? palette.surfaceTonal
                          : palette.surface,
                        borderColor: active ? palette.accent : palette.outline,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.albumTitle, { color: palette.ink }]}
                    >
                      {scope.title}
                    </Text>
                    <Text style={[styles.albumCount, { color: palette.inkMuted }]}>
                      {scope.count.toLocaleString()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {keptCount > 0 ? (
              <Pressable
                onPress={onResetKeptHistory}
                style={[
                  styles.resetButton,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.outline,
                  },
                ]}
              >
                <Text style={[styles.resetText, { color: palette.onToss }]}>
                  Reset {keptCount.toLocaleString()} previously kept photos
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '78%',
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  closeButton: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetContent: {
    gap: SPACING.md,
    paddingBottom: SPACING.lg,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginTop: SPACING.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  chip: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  albumList: {
    gap: SPACING.sm,
  },
  albumRow: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  albumTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  albumCount: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  resetButton: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  resetText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
