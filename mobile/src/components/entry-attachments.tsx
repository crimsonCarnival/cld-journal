import { ATTACHMENT_MIME_TYPES, isImageType } from '@journal/core';
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import {
  FileText,
  Image as PhotoIcon,
  Paperclip,
  Pilcrow,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { deleteLocalFiles, downloadFile, importFile, localFile } from '@/services/attachment-files';
import { useSyncStatus } from '@/services/sync-status';
import {
  addAttachment,
  listAttachments,
  removeAttachment,
  retryUpload,
  setLocalName,
  type Attachment,
} from '@/storage/attachments';
import type { SqlDb } from '@/storage/sql';
import { useTheme } from '@/theme/theme-provider';

type Options = {
  db: SqlDb;
  userId: string;
  entryId: string;
  /** Runs the write once the entry exists (creating it first if needed), then syncs. */
  withEntry: (write: () => Promise<void>) => Promise<void>;
  syncSoon: () => void;
  /** Called after a file is removed, so the editor can drop inline photos that point at it. */
  onRemoved?: (id: string) => void;
};

export type EntryAttachments = ReturnType<typeof useEntryAttachments>;

/** A local copy of the file, downloading it first if this device does not have it. */
export async function ensureLocal(db: SqlDb, userId: string, item: Attachment): Promise<File> {
  let name = item.localName;
  if (!name || !localFile(userId, name).exists) {
    name = await downloadFile(userId, item);
    await setLocalName(db, item.id, name);
  }
  return localFile(userId, name);
}

/**
 * Hands the file to the system: Quick Look in-process on iOS; on Android an
 * intent to another app, which can keep a copy outside the app lock, so ask first.
 */
export function openOutside(file: File, item: Attachment, t: TFunction): Promise<void> {
  const preview = () => file.preview({ title: item.originalFilename, mimeType: item.mimeType });
  if (Platform.OS !== 'android') return preview();
  return new Promise((resolve, reject) =>
    Alert.alert(
      t('attachments.leaveTitle'),
      t('attachments.leaveBody', { name: item.originalFilename }),
      [
        { text: t('common.cancel'), style: 'cancel', onPress: () => resolve() },
        { text: t('attachments.leaveConfirm'), onPress: () => preview().then(resolve, reject) },
      ],
      { cancelable: true, onDismiss: () => resolve() },
    ),
  );
}

/** The files attached to an entry: list, add, open and remove. */
export function useEntryAttachments({
  db,
  userId,
  entryId,
  withEntry,
  syncSoon,
  onRemoved,
}: Options) {
  const { t } = useTranslation();
  const [items, setItems] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const status = useSyncStatus((state) => state.status);

  const reload = useCallback(() => listAttachments(db, entryId).then(setItems), [db, entryId]);
  useEffect(() => {
    void reload();
  }, [reload, status]);

  /** Picks and imports a file. Resolves to the new attachment, or null if cancelled or refused. */
  const add = async (kind: 'photo' | 'file'): Promise<Attachment | null> => {
    setMessage(null);
    setBusy(true);
    const id = randomUUID();
    try {
      let file: File;
      let filename: string | undefined;
      if (kind === 'photo') {
        const picked = await launchImageLibraryAsync({ mediaTypes: ['images'] });
        if (picked.canceled || !picked.assets[0]) return null;
        file = new File(picked.assets[0].uri);
        filename = picked.assets[0].fileName ?? undefined;
      } else {
        const picked = await File.pickFileAsync({ mimeTypes: [...ATTACHMENT_MIME_TYPES] });
        if (picked.canceled) return null;
        file = picked.result;
      }
      const imported = await importFile(userId, id, file, filename);
      if (!imported.ok) {
        setMessage(t(`attachments.${imported.problem}`));
        return null;
      }
      let added: Attachment | null = null;
      await withEntry(async () => {
        added = await addAttachment(db, { id, userId, entryId, ...imported.file });
      });
      await reload();
      return added;
    } catch {
      // The copy may exist without its row; the next app start sweeps it.
      setMessage(t('attachments.addFailed'));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const open = async (item: Attachment) => {
    setMessage(null);
    if (item.uploadState === 'failed') {
      await retryUpload(db, item.id);
      syncSoon();
      await reload();
      return;
    }
    if (isImageType(item.mimeType)) {
      router.push({ pathname: '/attachment/[id]', params: { id: item.id, entryId } });
      return;
    }
    try {
      const file = await ensureLocal(db, userId, item);
      await reload();
      await openOutside(file, item, t);
    } catch {
      setMessage(t('attachments.openFailed'));
    }
  };

  const remove = (item: Attachment) =>
    Alert.alert(t('attachments.removeConfirmTitle'), t('attachments.removeConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('attachments.removeConfirm'),
        style: 'destructive',
        onPress: () =>
          void removeAttachment(db, item.id).then(async (localNames) => {
            deleteLocalFiles(userId, localNames);
            onRemoved?.(item.id);
            syncSoon();
            await reload();
          }),
      },
    ]);

  return { items, busy, message, add, open, remove, reload };
}

/**
 * Thumbnails between the title and the text (Option B′). Hidden when the
 * entry has no files; the editor also hides it while the keyboard is open.
 */
export function AttachmentStrip({
  attachments: { items, open, remove, message },
  userId,
}: {
  attachments: EntryAttachments;
  userId: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (items.length === 0 && !message) return null;
  return (
    <View className="border-b border-border">
      {items.length > 0 ? (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-2 px-5 py-2"
        >
          {items.map((item) => {
            const local = item.localName ? localFile(userId, item.localName) : null;
            const thumbnail = local?.exists && isImageType(item.mimeType) ? local.uri : null;
            const state =
              item.uploadState === 'uploaded' ? null : t(`attachments.${item.uploadState}`);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${t('attachments.open', { name: item.originalFilename })}${state ? `. ${state}` : ''}`}
                accessibilityHint={t('attachments.remove', { name: item.originalFilename })}
                onPress={() => void open(item)}
                onLongPress={() => remove(item)}
                className="size-14 overflow-hidden rounded-lg bg-secondary active:opacity-70"
              >
                {thumbnail ? (
                  <Image
                    source={{ uri: thumbnail }}
                    style={{ width: '100%', height: '100%' }}
                    contentFit="cover"
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <View className="flex-1 items-center justify-center gap-0.5 px-1">
                    <FileText color={colors.text} size={18} />
                    <Text numberOfLines={1} className="font-label text-[10px] text-muted">
                      {item.originalFilename.split('.').pop()?.toUpperCase()}
                    </Text>
                  </View>
                )}
                {item.uploadState !== 'uploaded' ? (
                  <View
                    className={`absolute bottom-0 h-1 w-full ${
                      item.uploadState === 'failed' ? 'bg-danger' : 'bg-accent'
                    }`}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {message ? (
        <Text accessibilityLiveRegion="polite" className="px-5 pb-2 font-body text-sm text-danger">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

/** "+ Add" sheet: a photo in the text, a photo or a file in the strip. */
export function AddSheet({
  visible,
  busy,
  onClose,
  onPick,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onPick: (kind: 'inlinePhoto' | 'photo' | 'file') => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const option = (kind: 'inlinePhoto' | 'photo' | 'file', label: string, Icon: LucideIcon) => (
    <Pressable
      key={kind}
      accessibilityRole="button"
      disabled={busy}
      onPress={() => onPick(kind)}
      className="min-h-14 flex-row items-center gap-3 rounded-xl px-3 active:bg-secondary"
    >
      <Icon color={colors.text} size={22} />
      <Text className="font-label text-base text-text">{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}
        onPress={onClose}
        className="flex-1 bg-text opacity-30"
      />
      <View className="rounded-t-3xl bg-surface px-3 pb-8 pt-4">
        <Text accessibilityRole="header" className="px-3 pb-2 font-title text-xl text-text">
          {t('attachments.addTitle')}
        </Text>
        {busy ? <ActivityIndicator color={colors.text} /> : null}
        {option('inlinePhoto', t('attachments.photoInText'), Pilcrow)}
        {option('photo', t('attachments.addPhoto'), PhotoIcon)}
        {option('file', t('attachments.add'), Paperclip)}
      </View>
    </Modal>
  );
}
