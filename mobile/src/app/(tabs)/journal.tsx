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
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Reload when the tab regains focus (e.g. after closing the editor) or the
  // filter changes.
  useFocusEffect(
    useCallback(() => {
      if (!data) return;
      let cancelled = false;
      void listEntries(data.db, { limit: PAGE, favoritesOnly }).then((page) => {
        if (cancelled) return;
        setEntries(page);
        setHasMore(page.length === PAGE);
      });
      return () => {
        cancelled = true;
      };
    }, [data, favoritesOnly]),
  );

  const loadMore = () => {
    if (!data || !entries || !hasMore) return;
    void listEntries(data.db, { limit: PAGE, favoritesOnly, after: entries.at(-1) }).then(
      (page) => {
        setEntries((prev) => [...(prev ?? []), ...page]);
        setHasMore(page.length === PAGE);
      },
    );
  };

  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <Screen title={t('tabs.journal')}>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: favoritesOnly }}
        onPress={() => setFavoritesOnly((on) => !on)}
        className={`mb-2 min-h-10 flex-row items-center gap-2 self-start rounded-full border px-4 ${
          favoritesOnly ? 'border-accent bg-accent' : 'border-border bg-surface'
        }`}
      >
        <Star
          color={favoritesOnly ? colors.onAccent : colors.text}
          fill={favoritesOnly ? colors.onAccent : 'transparent'}
          size={16}
        />
        <Text className={`text-sm font-medium ${favoritesOnly ? 'text-on-accent' : 'text-text'}`}>
          {t('journal.favoritesOnly')}
        </Text>
      </Pressable>
      {entries?.length === 0 ? (
        <EmptyState message={t(favoritesOnly ? 'journal.favoritesEmpty' : 'journal.empty')} />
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
