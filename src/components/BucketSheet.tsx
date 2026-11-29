import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ContactSheetPalette, RADII, SPACING, TOUCH_MIN } from '../theme';
import { BucketEntry } from '../triageEngine';

interface BucketSheetProps {
  visible: boolean;
  palette: ContactSheetPalette;
  bucket: BucketEntry[];
  isTrashing: boolean;
  isExitPrompt: boolean;
  errorMessage: string | null;
  onMoveToRecycleBin: () => void;
  onExitKeepInBucket: () => void;
  onClose: () => void;
}

const BucketCell = React.memo(
  ({
    entry,
    palette,
  }: {
    entry: BucketEntry;
    palette: ContactSheetPalette;
  }) => {
    const source =
      typeof entry.asset.uri === 'string'
        ? { uri: entry.asset.uri }
        : entry.asset.uri;
    return (
      <View
        style={[
          styles.cell,
          {
            backgroundColor: palette.surface,
            borderColor: palette.outline,
          },
        ]}
      >
        <Image
          source={source}
          recyclingKey={entry.asset.id}
          style={styles.thumb}
          contentFit="cover"
          cachePolicy="memory-disk"
          decodeFormat="rgb"
          priority="low"
        />
        {entry.asset.mediaType === 'video' ? (
          <View
            style={[
              styles.videoBadge,
              { backgroundColor: palette.frameBadgeBg },
            ]}
          >
            <Ionicons name="videocam" size={11} color={palette.frameBadgeInk} />
          </View>
        ) : null}
      </View>
    );
  },
);
BucketCell.displayName = 'BucketCell';

export function BucketSheet({
  visible,
  palette,
  bucket,
  isTrashing,
  isExitPrompt,
  errorMessage,
  onMoveToRecycleBin,
  onExitKeepInBucket,
  onClose,
}: BucketSheetProps) {
  const insets = useSafeAreaInsets();
  const count = bucket.length;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={isTrashing ? undefined : onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: palette.scrim }]}>
        <Pressable
          style={styles.dismissArea}
          onPress={isTrashing ? undefined : onClose}
        />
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
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="trash-outline" size={20} color={palette.onToss} />
              <Text style={[styles.title, { color: palette.ink }]}>
                Trash Bucket · {count.toLocaleString()}
              </Text>
            </View>
            <Pressable
              disabled={isTrashing}
              onPress={onClose}
              style={[
                styles.closeButton,
                {
                  backgroundColor: palette.surfaceTonal,
                  opacity: isTrashing ? 0.45 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Close trash bucket"
            >
              <Ionicons name="close" size={20} color={palette.ink} />
            </Pressable>
          </View>

          <Text style={[styles.subtitle, { color: palette.inkMuted }]}>
            {count === 0
              ? 'Swipe left on photos or videos in any folder to queue them here cleanly with zero popups.'
              : isExitPrompt
                ? `${count} ${count === 1 ? 'item is' : 'items are'} waiting in your Bucket. Move them to Android Recycle Bin before leaving?`
                : 'Everything queued here moves straight to your Android Recycle Bin in one confirmation. Empty or restore permanently from your device Recycle Bin.'}
          </Text>

          {errorMessage ? (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: palette.tossContainer,
                  borderColor: palette.toss,
                },
              ]}
            >
              <Text style={[styles.errorText, { color: palette.onToss }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {count > 0 ? (
            <FlatList
              data={bucket}
              keyExtractor={(item) => item.asset.id}
              numColumns={4}
              style={styles.gridWrap}
              contentContainerStyle={styles.gridContent}
              columnWrapperStyle={styles.gridRow}
              showsVerticalScrollIndicator={false}
              initialNumToRender={16}
              maxToRenderPerBatch={16}
              windowSize={5}
              removeClippedSubviews={Platform.OS === 'android'}
              renderItem={({ item }) => (
                <BucketCell entry={item} palette={palette} />
              )}
            />
          ) : null}

          <View style={styles.actions}>
            {count > 0 ? (
              <Pressable
                disabled={isTrashing}
                onPress={onMoveToRecycleBin}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: palette.tossFilled,
                    opacity: isTrashing ? 0.72 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Move ${count} items to Android Recycle Bin`}
              >
                {isTrashing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="trash-bin-outline" size={18} color="#FFFFFF" />
                )}
                <Text style={styles.primaryBtnText}>
                  {isTrashing
                    ? 'Moving to Recycle Bin...'
                    : `Move ${count.toLocaleString()} to Recycle Bin`}
                </Text>
              </Pressable>
            ) : null}

            {isExitPrompt && count > 0 ? (
              <Pressable
                disabled={isTrashing}
                onPress={onExitKeepInBucket}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: palette.surfaceTonal,
                    borderColor: palette.outline,
                    opacity: isTrashing ? 0.5 : 1,
                  },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: palette.ink }]}>
                  Exit App (Keep in Bucket)
                </Text>
              </Pressable>
            ) : (
              <Pressable
                disabled={isTrashing}
                onPress={onClose}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: palette.surfaceTonal,
                    borderColor: palette.outline,
                    opacity: isTrashing ? 0.5 : 1,
                  },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: palette.ink }]}>
                  {count === 0 ? 'Close' : 'Keep Swiping'}
                </Text>
              </Pressable>
            )}
          </View>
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
    maxHeight: '84%',
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  closeButton: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  errorBanner: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  gridWrap: {
    maxHeight: 280,
  },
  gridContent: {
    gap: SPACING.xs,
  },
  gridRow: {
    gap: SPACING.xs,
  },
  cell: {
    flex: 1,
    maxWidth: '24%',
    aspectRatio: 1,
    borderRadius: RADII.sm,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    borderRadius: 4,
    padding: 3,
  },
  actions: {
    gap: SPACING.sm,
  },
  primaryBtn: {
    minHeight: TOUCH_MIN + 4,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  secondaryBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
