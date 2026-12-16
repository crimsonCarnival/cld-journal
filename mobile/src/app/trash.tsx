import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/screen';
import { useData } from '@/services/data-provider';
import {
  deletePermanently,
  listEntries,
  restoreFromTrash,
  type EntrySummary,
} from '@/storage/entries';
import { useTheme } from '@/theme/theme-provider';

// The trash shows everything at once: it only holds what the user deleted,
// so it stays small. Paging can come later if that turns out wrong.
const LIMIT = 500;

export default function TrashScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [entries, setEntries] = useState<EntrySummary[] | null>(null);

  const reload = useCallback(async () => {
    if (!data) return;
    setEntries(await listEntries(data.db, { trashed: true, limit: LIMIT }));
  }, [data]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const restore = async (id: string) => {
    if (!data) return;
    await restoreFromTrash(data.db, id);
    data.syncSoon();
    await reload();
  };

  const confirmDelete = (id: string) => {
    if (!data) return;
    Alert.alert(t('trash.deleteConfirmTitle'), t('trash.deleteConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('trash.deleteForever'),
        style: 'destructive',
        onPress: () =>
          void deletePermanently(data.db, id).then(() => {
            data.syncSoon();
            return reload();
          }),
      },
    ]);
  };

  const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center px-2 pt-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => router.back()}
          className="size-12 items-center justify-center rounded-full active:bg-secondary"
        >
          <ChevronLeft color={colors.text} size={26} />
        </Pressable>
        <Text accessibilityRole="header" className="text-[28px] font-semibold text-text">
          {t('trash.title')}
        </Text>
      </View>

      {entries?.length === 0 ? (
        <EmptyState message={t('trash.empty')} />
      ) : (
        <FlatList
          className="px-4"
          data={entries ?? []}
          keyExtractor={(entry) => entry.id}
          renderItem={({ item }) => (
            <View className="border-b border-border py-3">
              <Text numberOfLines={1} className="text-base font-semibold text-text">
                {item.title ?? t('journal.untitled')}
              </Text>
              <Text className="text-sm text-muted">
                {dateFormat.format(new Date(item.journalAt))}
              </Text>
              {item.contentText ? (
                <Text numberOfLines={2} className="mt-1 text-sm text-text">
                  {item.contentText}
                </Text>
              ) : null}
              <View className="mt-2 flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void restore(item.id)}
                  className="min-h-11 justify-center rounded-lg bg-secondary px-4 active:opacity-70"
                >
                  <Text className="text-sm font-medium text-text">{t('trash.restore')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => confirmDelete(item.id)}
                  className="min-h-11 justify-center rounded-lg px-4 active:bg-secondary"
                >
                  <Text className="text-sm font-medium text-danger">
                    {t('trash.deleteForever')}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
