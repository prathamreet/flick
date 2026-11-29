import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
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
import { formatPhotoDate, PhotoAsset } from '../triageEngine';

interface ReviewCellProps {
  item: PhotoAsset;
  index: number;
  isRescued: boolean;
  palette: ContactSheetPalette;
  onToggle: (id: string) => void;
  onInspect: (asset: PhotoAsset) => void;
}

const ReviewCell = memo(function ReviewCell({
  item,
  index,
  isRescued,
  palette,
  onToggle,
  onInspect,
}: ReviewCellProps) {
  return (
    <Pressable
      onPress={() => onToggle(item.id)}
      onLongPress={() => onInspect(item)}
      delayLongPress={240}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !isRescued }}
      accessibilityLabel={`${item.filename}, ${
        isRescued ? 'rescued to keep' : 'marked to delete'
      }`}
      style={[
        styles.cell,
        {
          backgroundColor: palette.surfaceElevated,
          borderColor: isRescued ? palette.keep : palette.toss,
          opacity: isRescued ? 0.62 : 1,
        },
      ]}
    >
      <Image
        source={typeof item.uri === 'string' ? { uri: item.uri } : item.uri}
        recyclingKey={item.id}
        style={styles.thumb}
        contentFit="cover"
        cachePolicy="memory-disk"
        decodeFormat="rgb"
      />
      <View
        style={[
          styles.cellIndex,
          { backgroundColor: palette.frameBadgeBg },
        ]}
      >
        <Text style={[styles.cellIndexText, { color: palette.frameBadgeInk }]}>
          {String(index + 1).padStart(2, '0')}
        </Text>
      </View>

      <View
        style={[
          styles.statusChip,
          {
            backgroundColor: isRescued ? palette.keepFilled : palette.tossFilled,
          },
        ]}
      >
        <Ionicons
          name={isRescued ? 'checkmark' : 'trash-outline'}
          size={13}
          color="#FFFFFF"
        />
      </View>
    </Pressable>
  );
});

interface SessionReviewProps {
  palette: ContactSheetPalette;
  batchNumber: number;
  markedAssets: PhotoAsset[];
  rescuedIds: string[];
  canReturnToDeck: boolean;
  isDeleting: boolean;
  errorMessage: string | null;
  onToggleRescue: (assetId: string) => void;
  onConfirmDelete: () => void;
  onKeepAllAndContinue: () => void;
  onReturnToDeck: () => void;
}

export const SessionReview = memo(function SessionReview({
  palette,
  batchNumber,
  markedAssets,
  rescuedIds,
  canReturnToDeck,
  isDeleting,
  errorMessage,
  onToggleRescue,
  onConfirmDelete,
  onKeepAllAndContinue,
  onReturnToDeck,
}: SessionReviewProps) {
  const [inspectAsset, setInspectAsset] = useState<PhotoAsset | null>(null);
  const insets = useSafeAreaInsets();
  const rescuedSet = useMemo(() => new Set(rescuedIds), [rescuedIds]);
  const deleteCount = useMemo(
    () => markedAssets.filter((a) => !rescuedSet.has(a.id)).length,
    [markedAssets, rescuedSet],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isDeleting) return true;
      if (inspectAsset) {
        setInspectAsset(null);
        return true;
      }
      if (canReturnToDeck) {
        onReturnToDeck();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canReturnToDeck, inspectAsset, isDeleting, onReturnToDeck]);

  const keyExtractor = useCallback((item: PhotoAsset) => item.id, []);

  const renderCell = useCallback(
    ({ item, index }: { item: PhotoAsset; index: number }) => (
      <ReviewCell
        item={item}
        index={index}
        isRescued={rescuedSet.has(item.id)}
        palette={palette}
        onToggle={onToggleRescue}
        onInspect={setInspectAsset}
      />
    ),
    [onToggleRescue, palette, rescuedSet],
  );

  const rollLabel = String(batchNumber).padStart(2, '0');

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <View style={[styles.header, { borderBottomColor: palette.outline }]}>
        {canReturnToDeck ? (
          <Pressable
            onPress={onReturnToDeck}
            disabled={isDeleting}
            style={[styles.backBtn, { backgroundColor: palette.surfaceTonal }]}
            accessibilityRole="button"
            accessibilityLabel="Back to swipe deck"
          >
            <Ionicons name="arrow-back" size={20} color={palette.ink} />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}

        <View style={styles.headerText}>
          <Text style={[styles.title, { color: palette.ink }]}>
            Review Roll {rollLabel}
          </Text>
          <Text style={[styles.subtitle, { color: palette.inkMuted }]}>
            {deleteCount === 0
              ? 'All photos rescued — nothing will be deleted'
              : `${deleteCount} marked to delete · tap to rescue, hold to zoom`}
          </Text>
        </View>
      </View>

      {errorMessage ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: palette.tossContainer,
              borderColor: palette.toss,
            },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={18} color={palette.onToss} />
          <Text style={[styles.bannerText, { color: palette.onToss }]}>
            {errorMessage}
          </Text>
        </View>
      ) : null}

      {markedAssets.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="checkmark-circle-outline" size={44} color={palette.onKeep} />
          <Text style={[styles.emptyTitle, { color: palette.ink }]}>
            Clean Roll
          </Text>
          <Text style={[styles.emptyBody, { color: palette.inkMuted }]}>
            Every photo in this batch was kept. Ready for the next roll.
          </Text>
        </View>
      ) : (
        <FlatList
          data={markedAssets}
          keyExtractor={keyExtractor}
          numColumns={3}
          initialNumToRender={15}
          maxToRenderPerBatch={9}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={styles.grid}
          columnWrapperStyle={styles.gridRow}
          showsVerticalScrollIndicator={false}
          renderItem={renderCell}
        />
      )}

      <View
        style={[
          styles.footer,
          {
            backgroundColor: palette.surface,
            borderTopColor: palette.outline,
          },
        ]}
      >
        {deleteCount > 0 ? (
          <Pressable
            onPress={onConfirmDelete}
            disabled={isDeleting}
            style={[
              styles.primaryBtn,
              {
                backgroundColor: palette.tossFilled,
                opacity: isDeleting ? 0.7 : 1,
              },
            ]}
            accessibilityRole="button"
          >
            {isDeleting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="trash-outline" size={19} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  Delete {deleteCount} {deleteCount === 1 ? 'Photo' : 'Photos'}
                </Text>
              </>
            )}
          </Pressable>
        ) : (
          <Pressable
            onPress={onKeepAllAndContinue}
            style={[styles.primaryBtn, { backgroundColor: palette.keepFilled }]}
            accessibilityRole="button"
          >
            <Ionicons name="arrow-forward" size={19} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Continue to Next Roll</Text>
          </Pressable>
        )}

        {deleteCount > 0 ? (
          <Pressable
            onPress={onKeepAllAndContinue}
            disabled={isDeleting}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: palette.surfaceTonal,
                borderColor: palette.outline,
              },
            ]}
            accessibilityRole="button"
          >
            <Text style={[styles.secondaryBtnText, { color: palette.ink }]}>
              Keep All & Continue
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Modal
        visible={Boolean(inspectAsset)}
        transparent
        animationType="fade"
        onRequestClose={() => setInspectAsset(null)}
      >
        <View
          style={[
            styles.inspectBackdrop,
            {
              backgroundColor: palette.scrim,
              paddingTop: Math.max(SPACING.lg, insets.top + SPACING.sm),
              paddingBottom: Math.max(SPACING.lg, insets.bottom + SPACING.sm),
            },
          ]}
        >
          {inspectAsset ? (
            <View
              style={[
                styles.inspectCard,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.outline,
                },
              ]}
            >
              <Image
                source={
                  typeof inspectAsset.uri === 'string'
                    ? { uri: inspectAsset.uri }
                    : inspectAsset.uri
                }
                style={styles.inspectImage}
                contentFit="contain"
              />
              <View style={styles.inspectMeta}>
                <View style={styles.inspectInfo}>
                  <Text
                    numberOfLines={1}
                    style={[styles.inspectFilename, { color: palette.ink }]}
                  >
                    {inspectAsset.filename}
                  </Text>
                  <Text style={[styles.inspectDate, { color: palette.inkMuted }]}>
                    {formatPhotoDate(inspectAsset.creationTime)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    onToggleRescue(inspectAsset.id);
                    setInspectAsset(null);
                  }}
                  style={[
                    styles.inspectAction,
                    {
                      backgroundColor: rescuedSet.has(inspectAsset.id)
                        ? palette.tossContainer
                        : palette.keepContainer,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontWeight: '700',
                      color: rescuedSet.has(inspectAsset.id)
                        ? palette.onToss
                        : palette.onKeep,
                    }}
                  >
                    {rescuedSet.has(inspectAsset.id) ? 'Mark Toss' : 'Rescue'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setInspectAsset(null)}
                  style={[
                    styles.backBtn,
                    { backgroundColor: palette.surfaceTonal },
                  ]}
                >
                  <Ionicons name="close" size={20} color={palette.ink} />
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: 4,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontSize: 13,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  grid: {
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  gridRow: {
    gap: SPACING.sm,
  },
  cell: {
    flex: 1,
    maxWidth: '32%',
    aspectRatio: 1,
    borderRadius: RADII.md,
    borderWidth: 2,
    overflow: 'hidden',
    position: 'relative',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  cellIndex: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  cellIndexText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statusChip: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 14,
    textAlign: 'center',
    maxWidth: 280,
  },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderTopWidth: 1,
    gap: SPACING.sm,
  },
  primaryBtn: {
    minHeight: 54,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  secondaryBtn: {
    minHeight: TOUCH_MIN,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  inspectBackdrop: {
    flex: 1,
    padding: SPACING.lg,
    justifyContent: 'center',
  },
  inspectCard: {
    height: '76%',
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  inspectImage: {
    flex: 1,
    borderRadius: RADII.md,
  },
  inspectMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  inspectInfo: {
    flex: 1,
  },
  inspectFilename: {
    fontSize: 14,
    fontWeight: '600',
  },
  inspectDate: {
    fontSize: 12,
  },
  inspectAction: {
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
