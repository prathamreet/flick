import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ContactSheetPalette, RADII, SPACING } from '../theme';
import {
  formatDimensions,
  formatDuration,
  formatPhotoDate,
  PhotoAsset,
  TriageAction,
} from '../triageEngine';

export interface SwipeCardHandle {
  triggerSwipe: (action: TriageAction) => void;
}

interface SwipeCardProps {
  asset: PhotoAsset;
  nextAsset?: PhotoAsset;
  palette: ContactSheetPalette;
  onSwipe: (action: TriageAction) => void;
  onPlayVideo?: (asset: PhotoAsset) => void;
}

const SWIPE_THRESHOLD = 105;
const VELOCITY_THRESHOLD = 0.6;

export const SwipeCard = React.memo(
  forwardRef<SwipeCardHandle, SwipeCardProps>(
    ({ asset, nextAsset, palette, onSwipe, onPlayVideo }, ref) => {
      const { width: screenWidth } = useWindowDimensions();
      const flyDistanceRef = useRef(Math.max(screenWidth * 1.25, 480));
      flyDistanceRef.current = Math.max(screenWidth * 1.25, 480);

      const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
      const [containMode, setContainMode] = useState(false);
      const [loadError, setLoadError] = useState(false);
      const isAnimatingOut = useRef(false);
      const reduceMotionRef = useRef(false);
      const onSwipeRef = useRef(onSwipe);
      onSwipeRef.current = onSwipe;

      useEffect(() => {
        let mounted = true;
        void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
          if (mounted) reduceMotionRef.current = enabled;
        });
        const sub = AccessibilityInfo.addEventListener(
          'reduceMotionChanged',
          (enabled) => {
            reduceMotionRef.current = enabled;
          },
        );
        return () => {
          mounted = false;
          sub.remove();
        };
      }, []);

      useLayoutEffect(() => {
        isAnimatingOut.current = false;
        pan.setValue({ x: 0, y: 0 });
        setContainMode(false);
        setLoadError(false);
      }, [asset.id, pan]);

      const commitOut = (action: TriageAction) => {
        if (isAnimatingOut.current) return;
        isAnimatingOut.current = true;

        if (reduceMotionRef.current) {
          onSwipeRef.current(action);
          return;
        }

        const targetX =
          action === 'keep' ? flyDistanceRef.current : -flyDistanceRef.current;
        Animated.timing(pan, {
          toValue: { x: targetX, y: 24 },
          duration: 155,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) {
            onSwipeRef.current(action);
          } else {
            isAnimatingOut.current = false;
            pan.setValue({ x: 0, y: 0 });
          }
        });
      };

      useImperativeHandle(ref, () => ({
        triggerSwipe: commitOut,
      }));

      const panResponder = useMemo(
        () =>
          PanResponder.create({
            onStartShouldSetPanResponder: () => false,
            onMoveShouldSetPanResponder: (_, gesture) =>
              !isAnimatingOut.current &&
              Math.abs(gesture.dx) > 8 &&
              Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.1,
            onPanResponderMove: (_, gesture) => {
              pan.setValue({ x: gesture.dx, y: gesture.dy * 0.24 });
            },
            onPanResponderRelease: (_, gesture) => {
              if (isAnimatingOut.current) return;
              if (gesture.dx > SWIPE_THRESHOLD || gesture.vx > VELOCITY_THRESHOLD) {
                commitOut('keep');
              } else if (
                gesture.dx < -SWIPE_THRESHOLD ||
                gesture.vx < -VELOCITY_THRESHOLD
              ) {
                commitOut('trash');
              } else if (reduceMotionRef.current) {
                pan.setValue({ x: 0, y: 0 });
              } else {
                Animated.spring(pan, {
                  toValue: { x: 0, y: 0 },
                  friction: 7,
                  tension: 110,
                  useNativeDriver: true,
                }).start();
              }
            },
            onPanResponderTerminate: () => {
              if (!isAnimatingOut.current) {
                if (reduceMotionRef.current) {
                  pan.setValue({ x: 0, y: 0 });
                } else {
                  Animated.spring(pan, {
                    toValue: { x: 0, y: 0 },
                    friction: 7,
                    tension: 110,
                    useNativeDriver: true,
                  }).start();
                }
              }
            },
          }),
        [pan],
      );

      const rotate = pan.x.interpolate({
        inputRange: [-240, 0, 240],
        outputRange: ['-7deg', '0deg', '7deg'],
        extrapolate: 'clamp',
      });

      const trashOpacity = pan.x.interpolate({
        inputRange: [-120, -20, 0],
        outputRange: [1, 0, 0],
        extrapolate: 'clamp',
      });

      const keepOpacity = pan.x.interpolate({
        inputRange: [0, 20, 120],
        outputRange: [0, 0, 1],
        extrapolate: 'clamp',
      });

      const behindScale = pan.x.interpolate({
        inputRange: [-150, 0, 150],
        outputRange: [1, 0.96, 1],
        extrapolate: 'clamp',
      });

      const dims = useMemo(
        () => formatDimensions(asset.width, asset.height),
        [asset.height, asset.width],
      );
      const dateLabel = useMemo(
        () => formatPhotoDate(asset.creationTime),
        [asset.creationTime],
      );
      const durationLabel = useMemo(
        () => (asset.mediaType === 'video' ? formatDuration(asset.duration) : ''),
        [asset.duration, asset.mediaType],
      );
      const assetSource = useMemo(
        () => (typeof asset.uri === 'string' ? { uri: asset.uri } : asset.uri),
        [asset.uri],
      );
      const nextAssetSource = useMemo(
        () =>
          nextAsset
            ? typeof nextAsset.uri === 'string'
              ? { uri: nextAsset.uri }
              : nextAsset.uri
            : undefined,
        [nextAsset],
      );

      const isVideo = asset.mediaType === 'video';
      const assetCachePolicy =
        typeof asset.uri === 'string' && asset.uri.startsWith('content://')
          ? 'memory'
          : 'memory-disk';
      const nextCachePolicy =
        nextAsset &&
        typeof nextAsset.uri === 'string' &&
        nextAsset.uri.startsWith('content://')
          ? 'memory'
          : 'memory-disk';

      return (
        <View style={styles.stackContainer}>
          {nextAsset && nextAssetSource ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.card,
                styles.backCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.outline,
                  transform: [{ scale: behindScale }],
                },
              ]}
            >
              <View style={[styles.photoFrame, { backgroundColor: palette.background }]}>
                <Image
                  source={nextAssetSource}
                  recyclingKey={nextAsset.id}
                  style={styles.image}
                  contentFit="cover"
                  cachePolicy={nextCachePolicy}
                  priority="low"
                />
              </View>
              <View style={styles.metaRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.filename, { color: palette.inkMuted }]}
                >
                  {nextAsset.filename}
                </Text>
              </View>
            </Animated.View>
          ) : null}

          <Animated.View
            {...panResponder.panHandlers}
            style={[
              styles.card,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.outline,
                transform: [
                  { translateX: pan.x },
                  { translateY: pan.y },
                  { rotate },
                ],
              },
            ]}
          >
            <Pressable
              style={[styles.photoFrame, { backgroundColor: palette.background }]}
              onPress={() => setContainMode((prev) => !prev)}
              accessibilityRole="imagebutton"
              accessibilityLabel={`${isVideo ? 'Video' : 'Photo'} ${asset.filename}. Tap to toggle fit.`}
            >
              {loadError ? (
                <View style={styles.errorFallback}>
                  <Ionicons
                    name={isVideo ? 'videocam-off-outline' : 'image-outline'}
                    size={40}
                    color={palette.inkMuted}
                  />
                  <Text style={[styles.errorTitle, { color: palette.ink }]}>
                    Preview unavailable
                  </Text>
                  <Text style={[styles.errorBody, { color: palette.inkMuted }]}>
                    File may be missing, damaged, or in an unsupported format.
                  </Text>
                </View>
              ) : (
                <Image
                  source={assetSource}
                  recyclingKey={asset.id}
                  style={styles.image}
                  contentFit={containMode ? 'contain' : 'cover'}
                  cachePolicy={assetCachePolicy}
                  priority="high"
                  transition={reduceMotionRef.current ? 0 : 90}
                  onError={() => setLoadError(true)}
                />
              )}

              {isVideo ? (
                onPlayVideo ? (
                  <Pressable
                    onPress={() => onPlayVideo(asset)}
                    hitSlop={12}
                    style={[
                      styles.mediaBadge,
                      styles.mediaBadgeInteractive,
                      { backgroundColor: palette.frameBadgeBg },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Play video in system player"
                  >
                    <Ionicons
                      name="play"
                      size={12}
                      color={palette.frameBadgeInk}
                    />
                    <Text
                      style={[
                        styles.mediaBadgeText,
                        { color: palette.frameBadgeInk },
                      ]}
                    >
                      {durationLabel ? `VIDEO · ${durationLabel}` : 'VIDEO'}
                    </Text>
                  </Pressable>
                ) : (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.mediaBadge,
                      { backgroundColor: palette.frameBadgeBg },
                    ]}
                  >
                    <Ionicons
                      name="videocam"
                      size={12}
                      color={palette.frameBadgeInk}
                    />
                    <Text
                      style={[
                        styles.mediaBadgeText,
                        { color: palette.frameBadgeInk },
                      ]}
                    >
                      {durationLabel ? `VIDEO · ${durationLabel}` : 'VIDEO'}
                    </Text>
                  </View>
                )
              ) : null}

              <Animated.View
                pointerEvents="none"
                style={[
                  styles.stamp,
                  styles.stampRight,
                  {
                    borderColor: palette.toss,
                    backgroundColor: palette.tossContainer,
                    opacity: trashOpacity,
                  },
                ]}
              >
                <Text style={[styles.stampText, { color: palette.onToss }]}>
                  TRASH
                </Text>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                style={[
                  styles.stamp,
                  styles.stampLeft,
                  {
                    borderColor: palette.keep,
                    backgroundColor: palette.keepContainer,
                    opacity: keepOpacity,
                  },
                ]}
              >
                <Text style={[styles.stampText, { color: palette.onKeep }]}>
                  KEEP
                </Text>
              </Animated.View>
            </Pressable>

            <View style={styles.metaRow}>
              <Text
                numberOfLines={1}
                style={[styles.filename, { color: palette.ink }]}
              >
                {asset.filename}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.metaDetail, { color: palette.inkMuted }]}
              >
                {dims ? `${dims} · ${dateLabel}` : dateLabel}
              </Text>
            </View>
          </Animated.View>
        </View>
      );
    },
  ),
);

SwipeCard.displayName = 'SwipeCard';

const styles = StyleSheet.create({
  stackContainer: {
    flex: 1,
    position: 'relative',
    justifyContent: 'center',
  },
  card: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.sm,
    gap: SPACING.sm,
  },
  backCard: {
    top: 8,
    opacity: 0.72,
  },
  photoFrame: {
    flex: 1,
    borderRadius: RADII.md,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  errorFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorBody: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 260,
  },
  mediaBadge: {
    position: 'absolute',
    top: SPACING.md,
    left: SPACING.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  mediaBadgeInteractive: {
    minHeight: 32,
    paddingHorizontal: SPACING.md,
  },
  mediaBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  stamp: {
    position: 'absolute',
    top: SPACING.lg,
    borderWidth: 2,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  stampLeft: {
    left: SPACING.lg,
    transform: [{ rotate: '-8deg' }],
  },
  stampRight: {
    right: SPACING.lg,
    transform: [{ rotate: '8deg' }],
  },
  stampText: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    paddingBottom: 2,
  },
  filename: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  metaDetail: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
});
