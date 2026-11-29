import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ContactSheetPalette, RADII, SPACING, ThemePreference, TOUCH_MIN } from '../theme';
import { MediaFilter, SortOrder } from '../triageEngine';

interface SettingsSheetProps {
  visible: boolean;
  palette: ContactSheetPalette;
  sortOrder: SortOrder;
  mediaFilter: MediaFilter;
  themePreference: ThemePreference;
  keptCount: number;
  canManageMediaSilently: boolean;
  supportsManageMedia: boolean;
  onSelectSort: (sort: SortOrder) => void;
  onSelectMediaFilter: (filter: MediaFilter) => void;
  onSelectTheme: (pref: ThemePreference) => void;
  onOpenManageMediaSettings: () => void;
  onResetKeptHistory: () => void;
  onClose: () => void;
}

export function SettingsSheet({
  visible,
  palette,
  sortOrder,
  mediaFilter,
  themePreference,
  keptCount,
  canManageMediaSilently,
  supportsManageMedia,
  onSelectSort,
  onSelectMediaFilter,
  onSelectTheme,
  onOpenManageMediaSettings,
  onResetKeptHistory,
  onClose,
}: SettingsSheetProps) {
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
              Settings
            </Text>
            <Pressable
              onPress={onClose}
              style={[styles.closeButton, { backgroundColor: palette.surfaceTonal }]}
              accessibilityRole="button"
              accessibilityLabel="Close settings"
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
              Media Type
            </Text>
            <View style={styles.chipRow}>
              {(
                [
                  ['all', 'Photos & Videos'],
                  ['photo', 'Photos Only'],
                  ['video', 'Videos Only'],
                ] as const
              ).map(([filterKey, label]) => {
                const active = mediaFilter === filterKey;
                return (
                  <Pressable
                    key={filterKey}
                    onPress={() => onSelectMediaFilter(filterKey)}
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

            {Platform.OS === 'android' && supportsManageMedia ? (
              <>
                <Text style={[styles.sectionLabel, { color: palette.inkMuted }]}>
                  Recycle Bin Behavior
                </Text>
                <Pressable
                  onPress={onOpenManageMediaSettings}
                  style={[
                    styles.infoRow,
                    {
                      backgroundColor: palette.surface,
                      borderColor: canManageMediaSilently
                        ? palette.keep
                        : palette.outline,
                    },
                  ]}
                >
                  <View style={styles.infoCopy}>
                    <Text style={[styles.infoTitle, { color: palette.ink }]}>
                      {canManageMediaSilently
                        ? 'Zero-Popup Recycle Bin: Enabled'
                        : 'Enable Zero-Popup Recycle Bin'}
                    </Text>
                    <Text style={[styles.infoSub, { color: palette.inkMuted }]}>
                      {canManageMediaSilently
                        ? 'Emptying your Trash Bucket moves items to Recycle Bin with zero OS confirmation popups.'
                        : 'Grant Media Management access in Android Settings to skip the confirmation popup when emptying your Trash Bucket.'}
                    </Text>
                  </View>
                  <Ionicons
                    name={
                      canManageMediaSilently
                        ? 'checkmark-circle'
                        : 'open-outline'
                    }
                    size={20}
                    color={canManageMediaSilently ? palette.onKeep : palette.inkMuted}
                  />
                </Pressable>
              </>
            ) : null}

            <View
              style={[
                styles.recycleNote,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.outline,
                },
              ]}
            >
              <Ionicons name="trash-outline" size={18} color={palette.inkMuted} />
              <Text style={[styles.recycleText, { color: palette.inkMuted }]}>
                Flick only moves items to your device Recycle Bin. To restore or permanently delete them, open your phone Gallery or Files Trash.
              </Text>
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
                  Reset {keptCount.toLocaleString()} previously kept items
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
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    maxHeight: '82%',
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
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
  },
  infoRow: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  infoCopy: {
    flex: 1,
    gap: 3,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  infoSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  recycleNote: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  recycleText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  resetButton: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  resetText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
