import { imageAttachmentIds, isImageType } from '@journal/core';
import { colors as palette } from '@journal/design-tokens';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { MoreHorizontal, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
  useExclusiveGestures,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ensureLocal, openOutside } from '@/components/entry-attachments';
import { deleteDisplayCopy, deleteLocalFiles } from '@/services/attachment-files';
import { useEditorRequests } from '@/stores/editor-requests';
import { listAttachments, removeAttachment, type Attachment } from '@/storage/attachments';
import { getEntry } from '@/storage/entries';
import type { SqlDb } from '@/storage/sql';

// Photos are judged on a dark ground whatever the app theme, as in the system viewers.
const ink = palette.dark;
const MAX_ZOOM = 4;

type Props = { db: SqlDb; userId: string; syncSoon: () => void; entryId: string; startId: string };

const sizeLabel = (bytes: number, t: TFunction) =>
  bytes < 1024 * 1024
    ? t('attachments.sizeKb', { size: Math.max(1, Math.round(bytes / 1024)) })
    : t('attachments.sizeMb', { size: (bytes / (1024 * 1024)).toFixed(1) });

/** One photo: pinch or double-tap to zoom, pan while zoomed, single tap toggles the bars. */
function ZoomablePhoto({
  uri,
  label,
  zoomed,
  onToggleChrome,
  onZoomChange,
}: {
  uri: string;
  label: string;
  /** Panning is only on while zoomed; otherwise the swipe pages the list. */
  zoomed: boolean;
  onToggleChrome: () => void;
  onZoomChange: (zoomed: boolean) => void;
}) {
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const reset = () => {
    'worklet';
    scale.value = withTiming(1);
    x.value = withTiming(0);
    y.value = withTiming(0);
    scheduleOnRN(onZoomChange, false);
  };

  const pinch = usePinchGesture({
    onBegin: () => {
      startScale.value = scale.value;
    },
    onUpdate: (event) => {
      scale.value = Math.min(MAX_ZOOM, Math.max(1, startScale.value * event.scale));
    },
    onDeactivate: () => {
      if (scale.value <= 1.01) reset();
      else scheduleOnRN(onZoomChange, true);
    },
  });
  const pan = usePanGesture({
    enabled: zoomed,
    onBegin: () => {
      startX.value = x.value;
      startY.value = y.value;
    },
    onUpdate: (event) => {
      if (scale.value <= 1) return;
      x.value = startX.value + event.translationX;
      y.value = startY.value + event.translationY;
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      if (scale.value > 1) reset();
      else {
        scale.value = withTiming(2.5);
        scheduleOnRN(onZoomChange, true);
      }
    },
  });
  const singleTap = useTapGesture({ runOnJS: true, onActivate: onToggleChrome });

  const gesture = useSimultaneousGestures(pinch, pan, useExclusiveGestures(doubleTap, singleTap));
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ flex: 1 }, style]}>
        <Image
          source={{ uri }}
          style={{ flex: 1 }}
          contentFit="contain"
          accessibilityLabel={label}
          accessibilityIgnoresInvertColors
        />
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Full-screen photos of one entry, in reading order: photos in the text
 * first, then the rest of the strip. Files stay in the app; leaving it is
 * behind "More actions" and, on Android, a confirmation.
 */
export function PhotoViewer({ db, userId, syncSoon, entryId, startId }: Props) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const [photos, setPhotos] = useState<Attachment[] | null>(null);
  const [inText, setInText] = useState<Set<string>>(new Set());
  const [index, setIndex] = useState(0);
  const [uris, setUris] = useState<Record<string, string | 'error'>>({});
  const [chrome, setChrome] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const requestShowInText = useEditorRequests((state) => state.requestShowInText);
  const notifyRemoved = useEditorRequests((state) => state.notifyRemoved);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [entry, all] = await Promise.all([getEntry(db, entryId), listAttachments(db, entryId)]);
      const images = all.filter((item) => isImageType(item.mimeType));
      const inline = entry ? imageAttachmentIds(entry.contentJson) : [];
      const ordered = [
        ...inline.flatMap((id) => images.filter((item) => item.id === id)),
        ...images.filter((item) => !inline.includes(item.id)),
      ];
      if (cancelled) return;
      setInText(new Set(inline));
      setPhotos(ordered);
      setIndex(
        Math.max(
          0,
          ordered.findIndex((item) => item.id === startId),
        ),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [db, entryId, startId]);

  // Download the current photo and its neighbours, so swiping does not wait.
  useEffect(() => {
    if (!photos) return;
    for (const item of photos.slice(Math.max(0, index - 1), index + 2)) {
      if (uris[item.id]) continue;
      void ensureLocal(db, userId, item).then(
        (file) => setUris((all) => ({ ...all, [item.id]: file.uri })),
        () => setUris((all) => ({ ...all, [item.id]: 'error' })),
      );
    }
  }, [db, userId, photos, index, uris]);

  const current = photos?.[index];
  const close = () => router.back();

  const more = (item: Attachment) =>
    Alert.alert(item.originalFilename, undefined, [
      {
        text: t('attachments.openElsewhere'),
        onPress: () =>
          void ensureLocal(db, userId, item)
            .then((file) => openOutside(file, item, t))
            .catch(() => Alert.alert(t('attachments.openFailed'))),
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  const remove = (item: Attachment) =>
    Alert.alert(t('attachments.removeConfirmTitle'), t('attachments.removeConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('attachments.removeConfirm'),
        style: 'destructive',
        onPress: () =>
          void removeAttachment(db, item.id).then((localNames) => {
            deleteLocalFiles(userId, localNames);
            deleteDisplayCopy(userId, item.id);
            notifyRemoved(item.id);
            syncSoon();
            close();
          }),
      },
    ]);

  const meta = useMemo(() => {
    if (!current) return '';
    const state =
      current.uploadState === 'uploaded'
        ? sizeLabel(current.sizeBytes, t)
        : t(`attachments.${current.uploadState}`);
    return state;
  }, [current, t]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: ink.background }}>
      {photos ? (
        <FlatList
          data={photos}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.id}
          onMomentumScrollEnd={({ nativeEvent }) =>
            setIndex(Math.round(nativeEvent.contentOffset.x / width))
          }
          renderItem={({ item }) => {
            const uri = uris[item.id];
            return (
              <View style={{ width, flex: 1, justifyContent: 'center' }}>
                {uri && uri !== 'error' ? (
                  <ZoomablePhoto
                    uri={uri}
                    label={item.originalFilename}
                    zoomed={zoomed}
                    onToggleChrome={() => setChrome((shown) => !shown)}
                    onZoomChange={setZoomed}
                  />
                ) : (
                  <View className="items-center gap-3">
                    {uri === 'error' ? null : <ActivityIndicator color={ink.text} />}
                    <Text style={{ color: ink.muted }} className="font-label text-sm">
                      {t(uri === 'error' ? 'attachments.notHere' : 'attachments.downloading')}
                    </Text>
                  </View>
                )}
              </View>
            );
          }}
        />
      ) : null}

      {chrome && current ? (
        <>
          <View className="absolute left-0 right-0 top-0 flex-row items-center px-3 pt-12">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('attachments.close')}
              onPress={close}
              style={{ backgroundColor: ink.secondary }}
              className="size-11 items-center justify-center rounded-full active:opacity-70"
            >
              <X color={ink.text} size={22} />
            </Pressable>
            <Text
              accessibilityLiveRegion="polite"
              style={{ color: ink.text }}
              className="flex-1 text-center font-label text-sm"
            >
              {t('attachments.position', { index: index + 1, total: photos?.length ?? 0 })}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('attachments.more')}
              onPress={() => more(current)}
              style={{ backgroundColor: ink.secondary }}
              className="size-11 items-center justify-center rounded-full active:opacity-70"
            >
              <MoreHorizontal color={ink.text} size={22} />
            </Pressable>
          </View>
          <View className="absolute bottom-0 left-0 right-0 gap-3 px-4 pb-10">
            <View>
              <Text numberOfLines={1} style={{ color: ink.text }} className="font-label text-base">
                {current.originalFilename}
              </Text>
              <Text style={{ color: ink.muted }} className="font-label text-sm">
                {meta}
              </Text>
            </View>
            <View className="flex-row gap-2">
              {inText.has(current.id) ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    requestShowInText(current.id);
                    close();
                  }}
                  style={{ backgroundColor: ink.secondary }}
                  className="min-h-12 flex-1 items-center justify-center rounded-full active:opacity-70"
                >
                  <Text style={{ color: ink.text }} className="font-label text-base">
                    {t('attachments.showInText')}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => remove(current)}
                style={{ backgroundColor: ink.secondary }}
                className="min-h-12 items-center justify-center rounded-full px-5 active:opacity-70"
              >
                <Text style={{ color: ink.text }} className="font-label text-base">
                  {t('attachments.removeConfirm')}
                </Text>
              </Pressable>
            </View>
          </View>
        </>
      ) : null}
    </SafeAreaView>
  );
}
