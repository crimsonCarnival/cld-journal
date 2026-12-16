import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { ScreenFrame } from '@/components/screen';

import { BackHeader, EmptyState } from '@/components/screen';
import { useData } from '@/services/data-provider';
import {
  deleteTag,
  listTags,
  renameTag,
  TagNameTakenError,
  type TagWithCount,
} from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

type Editing = { id: string; name: string; error: string | null };

export default function TagsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [tags, setTags] = useState<TagWithCount[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);

  const reload = useCallback(async () => {
    if (!data) return;
    setTags(await listTags(data.db));
  }, [data]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const saveRename = async () => {
    if (!data || !editing) return;
    try {
      await renameTag(data.db, editing.id, editing.name);
    } catch (error) {
      setEditing({
        ...editing,
        error: t(
          error instanceof TagNameTakenError ? 'tagManager.nameTaken' : 'tagManager.invalidName',
        ),
      });
      return;
    }
    setEditing(null);
    data.syncSoon();
    await reload();
  };

  const confirmDelete = (tag: TagWithCount) => {
    if (!data) return;
    Alert.alert(t('tagManager.deleteConfirmTitle'), t('tagManager.deleteConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('tagManager.delete'),
        style: 'destructive',
        onPress: () =>
          void deleteTag(data.db, tag.id).then(() => {
            data.syncSoon();
            return reload();
          }),
      },
    ]);
  };

  return (
    <ScreenFrame>
      <BackHeader title={t('tagManager.title')} />
      {tags?.length === 0 ? (
        <EmptyState message={t('tagManager.empty')} />
      ) : (
        <FlatList
          className="px-4"
          data={tags ?? []}
          keyExtractor={(tag) => tag.id}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) =>
            editing?.id === item.id ? (
              <View className="border-b border-border py-3">
                <TextInput
                  value={editing.name}
                  onChangeText={(name) => setEditing({ ...editing, name, error: null })}
                  onSubmitEditing={() => void saveRename()}
                  accessibilityLabel={t('tagManager.renameLabel', { name: item.name })}
                  autoFocus
                  maxLength={50}
                  returnKeyType="done"
                  placeholderTextColor={colors.muted}
                  className="font-body min-h-12 rounded-md border border-border-strong bg-surface px-3 text-base text-text"
                />
                {editing.error ? (
                  <Text
                    accessibilityLiveRegion="polite"
                    className="font-body mt-1 text-sm text-danger"
                  >
                    {editing.error}
                  </Text>
                ) : null}
                <View className="mt-2 flex-row gap-2">
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void saveRename()}
                    className="min-h-11 justify-center rounded-lg bg-accent px-4 active:opacity-80"
                  >
                    <Text className="font-label text-sm text-on-accent">
                      {t('tagManager.save')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setEditing(null)}
                    className="min-h-11 justify-center rounded-lg px-4 active:bg-secondary"
                  >
                    <Text className="font-label text-sm text-text">{t('tagManager.cancel')}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View className="flex-row items-center border-b border-border py-3">
                <View className="flex-1">
                  <Text className="font-body text-lg text-text">#{item.name}</Text>
                  <Text className="font-body text-sm text-muted">
                    {t('calendar.entryCount', { count: item.entryCount })}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t('tagManager.rename')}: ${item.name}`}
                  onPress={() => setEditing({ id: item.id, name: item.name, error: null })}
                  className="min-h-11 justify-center rounded-lg px-3 active:bg-secondary"
                >
                  <Text className="font-label text-sm text-text">{t('tagManager.rename')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t('tagManager.delete')}: ${item.name}`}
                  onPress={() => confirmDelete(item)}
                  className="min-h-11 justify-center rounded-lg px-3 active:bg-secondary"
                >
                  <Text className="font-label text-sm text-danger">{t('tagManager.delete')}</Text>
                </Pressable>
              </View>
            )
          }
        />
      )}
    </ScreenFrame>
  );
}
