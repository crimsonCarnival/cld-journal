import { ATTACHMENT_MIME_TYPES, isImageType } from '@journal/core';
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import type { TFunction } from 'i18next';
import { Image } from 'expo-image';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { FileText, Paperclip, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';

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

type Props = {
  db: SqlDb;
  userId: string;
  entryId: string;
  /** Runs the write once the entry exists (creating it first if needed), then syncs. */
  withEntry: (write: () => Promise<void>) => Promise<void>;
  syncSoon: () => void;
};

const sizeLabel = (bytes: number, t: TFunction) =>
  bytes < 1024 * 1024
    ? t('attachments.sizeKb', { size: Math.max(1, Math.round(bytes / 1024)) })
    : t('attachments.sizeMb', { size: (bytes / (1024 * 1024)).toFixed(1) });

/** The files attached to an entry: add, open and remove. */
export function EntryAttachments({ db, userId, entryId, withEntry, syncSoon }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [items, setItems] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const status = useSyncStatus((state) => state.status);
  const uploaded = items.filter((item) => item.uploadState === 'uploaded').length;

  const reload = useCallback(() => listAttachments(db, entryId).then(setItems), [db, entryId]);
  useEffect(() => {
    void reload();
  }, [reload, status]);

  const add = async (photo = false) => {
    setMessage(null);
    setBusy(true);
    const id = randomUUID();
    try {
      let file: File;
      let filename: string | undefined;
      if (photo) {
        const picked = await launchImageLibraryAsync({ mediaTypes: ['images'] });
        if (picked.canceled || !picked.assets[0]) return;
        file = new File(picked.assets[0].uri);
        filename = picked.assets[0].fileName ?? undefined;
      } else {
        const picked = await File.pickFileAsync({ mimeTypes: [...ATTACHMENT_MIME_TYPES] });
        if (picked.canceled) return;
        file = picked.result;
      }
      const imported = await importFile(userId, id, file, filename);
      if (!imported.ok) {
        setMessage(t(`attachments.${imported.problem}`));
        return;
      }
      await withEntry(async () => {
        await addAttachment(db, { id, userId, entryId, ...imported.file });
      });
      await reload();
    } catch {
      // The copy may exist without its row; the next app start sweeps it.
      setMessage(t('attachments.addFailed'));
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
    try {
      let name = item.localName;
      if (!name || !localFile(userId, name).exists) {
        name = await downloadFile(userId, item);
        await setLocalName(db, item.id, name);
        await reload();
      }
      await localFile(userId, name).preview({
        title: item.originalFilename,
        mimeType: item.mimeType,
      });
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
            syncSoon();
            await reload();
          }),
      },
    ]);

  return (
    <View className="gap-2 px-5 pb-4">
      <Text className="font-title text-lg text-text">{t('attachments.title')}</Text>
      {uploaded < items.length && (
        <Text accessibilityLiveRegion="polite" className="font-label text-sm text-muted">
          {t('attachments.progress', { uploaded, total: items.length })}
        </Text>
      )}
      {items.map((item) => {
        const local = item.localName ? localFile(userId, item.localName) : null;
        const thumbnail = local?.exists && isImageType(item.mimeType) ? local.uri : null;
        return (
          <View key={item.id} className="flex-row items-center border-b border-border py-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('attachments.open', { name: item.originalFilename })}
              onPress={() => void open(item)}
              className="flex-1 flex-row items-center gap-3 active:opacity-70"
            >
              {thumbnail ? (
                <Image
                  source={{ uri: thumbnail }}
                  style={{ width: 44, height: 44, borderRadius: 8 }}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View className="size-11 items-center justify-center rounded-lg bg-secondary">
                  <FileText color={colors.text} size={20} />
                </View>
              )}
              <View className="flex-1">
                <Text numberOfLines={1} className="font-body text-base text-text">
                  {item.originalFilename}
                </Text>
                <Text
                  className={`font-label text-xs ${
                    item.uploadState === 'failed' ? 'text-danger' : 'text-muted'
                  }`}
                >
                  {item.uploadState === 'uploaded'
                    ? sizeLabel(item.sizeBytes, t)
                    : t(`attachments.${item.uploadState}`)}
                </Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('attachments.remove', { name: item.originalFilename })}
              onPress={() => remove(item)}
              className="size-12 items-center justify-center rounded-full active:bg-secondary"
            >
              <X color={colors.muted} size={20} />
            </Pressable>
          </View>
        );
      })}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void add()}
        className="min-h-12 flex-row items-center gap-2 self-start rounded-full px-1 active:opacity-70"
      >
        {busy ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <Paperclip color={colors.text} size={20} />
        )}
        <Text className="font-label text-base text-text">
          {t(busy ? 'attachments.adding' : 'attachments.add')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void add(true)}
        className="min-h-12 justify-center self-start px-1 active:opacity-70"
      >
        <Text className="font-label text-base text-text">{t('attachments.addPhoto')}</Text>
      </Pressable>
      {message ? (
        <Text accessibilityLiveRegion="polite" className="font-body text-sm text-danger">
          {message}
        </Text>
      ) : null}
    </View>
  );
}
