import { router, useFocusEffect } from 'expo-router';
import { Star } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, Text, View } from 'react-native';

import { EmptyState, Screen } from '@/components/screen';
import { useData } from '@/services/data-provider';
import { listEntries, type EntrySummary } from '@/storage/entries';
import { useTheme } from '@/theme/theme-provider';

const PAGE = 30;

export default function JournalScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [entries, setEntries] = useState<EntrySummary[] | null>(null);
  const [hasMore, setHasMore] = useState(false);

  // Reload when the tab regains focus, e.g. after closing the editor.
  useFocusEffect(
    useCallback(() => {
      if (!data) return;
      let cancelled = false;
      void listEntries(data.db, { limit: PAGE }).then((page) => {
        if (cancelled) return;
        setEntries(page);
        setHasMore(page.length === PAGE);
      });
      return () => {
        cancelled = true;
      };
    }, [data]),
  );

  const loadMore = () => {
    if (!data || !entries || !hasMore) return;
    void listEntries(data.db, { limit: PAGE, after: entries.at(-1) }).then((page) => {
      setEntries((prev) => [...(prev ?? []), ...page]);
      setHasMore(page.length === PAGE);
    });
  };

  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <Screen title={t('tabs.journal')}>
      {entries?.length === 0 ? (
        <EmptyState message={t('journal.empty')} />
      ) : (
        <FlatList
          data={entries ?? []}
          keyExtractor={(entry) => entry.id}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/entry/[id]', params: { id: item.id } })}
              className="border-b border-border py-3 active:bg-secondary"
            >
              <View className="flex-row items-center gap-2">
                <Text numberOfLines={1} className="flex-1 text-base font-semibold text-text">
                  {item.title ?? t('journal.untitled')}
                </Text>
                {item.isFavorite ? (
                  <Star
                    accessibilityLabel={t('journal.favorite')}
                    color={colors.muted}
                    fill={colors.muted}
                    size={16}
                  />
                ) : null}
              </View>
              <Text className="text-sm text-muted">
                {dateFormat.format(new Date(item.journalAt))}
              </Text>
              {item.contentText ? (
                <Text numberOfLines={2} className="mt-1 text-sm text-text">
                  {item.contentText}
                </Text>
              ) : null}
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}
