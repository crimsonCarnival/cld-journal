import { localDateOf } from '@journal/core';
import { useFocusEffect } from 'expo-router';
import { ArrowDownUp, SlidersHorizontal, Star } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, SectionList, Text, View } from 'react-native';

import { Chip } from '@/components/chip';
import {
  activeFilterCount,
  EMPTY_FILTERS,
  EntryFilters,
  toEntryFilter,
  type FilterState,
} from '@/components/entry-filters';
import { EntryRow } from '@/components/entry-row';
import { EmptyState, Screen } from '@/components/screen';
import { deviceTimeZone, formatDayHeading } from '@/lib/format';
import { useData } from '@/services/data-provider';
import { listEntries, type EntrySummary } from '@/storage/entries';
import { listTags, tagsForEntries, type Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

const PAGE = 30;

type Section = { title: string; data: EntrySummary[] };

/** Consecutive entries of the same local day become one section. */
function groupByDay(entries: EntrySummary[], language: string): Section[] {
  const sections: Section[] = [];
  for (const entry of entries) {
    const last = sections.at(-1);
    if (last && last.data[0]?.entryDate === entry.entryDate) last.data.push(entry);
    else sections.push({ title: formatDayHeading(entry.entryDate, language), data: [entry] });
  }
  return sections;
}

export default function JournalScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [entries, setEntries] = useState<EntrySummary[] | null>(null);
  const [entryTags, setEntryTags] = useState<Map<string, Tag[]>>(new Map());
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const query = useMemo(
    () => ({ ...toEntryFilter(filters, localDateOf(new Date(), deviceTimeZone())), order }),
    [filters, order],
  );

  const loadFirstPage = useCallback(async () => {
    if (!data) return;
    const [page, tags] = await Promise.all([
      listEntries(data.db, { ...query, limit: PAGE }),
      listTags(data.db),
    ]);
    setEntries(page);
    setHasMore(page.length === PAGE);
    setAllTags(tags);
    setEntryTags(
      await tagsForEntries(
        data.db,
        page.map((e) => e.id),
      ),
    );
  }, [data, query]);

  // Reload when the tab regains focus (e.g. after closing the editor) or the
  // query changes.
  useFocusEffect(
    useCallback(() => {
      void loadFirstPage();
    }, [loadFirstPage]),
  );

  // onEndReached can fire again before the previous page arrives; without
  // this guard the same page would be appended twice.
  const loadingMore = useRef(false);
  const loadMore = async () => {
    if (!data || !entries || !hasMore || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await listEntries(data.db, { ...query, limit: PAGE, after: entries.at(-1) });
      const more = await tagsForEntries(
        data.db,
        page.map((e) => e.id),
      );
      setEntries((prev) => [...(prev ?? []), ...page]);
      setEntryTags((prev) => new Map([...prev, ...more]));
      setHasMore(page.length === PAGE);
    } finally {
      loadingMore.current = false;
    }
  };

  // Pull to refresh: fetch other devices' changes, then reread the cache.
  const refresh = async () => {
    if (!data) return;
    setRefreshing(true);
    try {
      await data.syncNow();
      await loadFirstPage();
    } finally {
      setRefreshing(false);
    }
  };

  const sections = useMemo(
    () => groupByDay(entries ?? [], i18n.language),
    [entries, i18n.language],
  );
  const filterCount = activeFilterCount(filters);
  const filtered = filterCount > 0 || filters.favoritesOnly;

  return (
    <Screen title={t('tabs.journal')}>
      <View className="mb-2 flex-row flex-wrap items-center gap-2">
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: filters.favoritesOnly }}
          onPress={() => setFilters((f) => ({ ...f, favoritesOnly: !f.favoritesOnly }))}
          className={`min-h-10 flex-row items-center gap-2 rounded-full border px-4 ${
            filters.favoritesOnly ? 'border-accent bg-accent' : 'border-border bg-surface'
          }`}
        >
          <Star
            color={filters.favoritesOnly ? colors.onAccent : colors.text}
            fill={filters.favoritesOnly ? colors.onAccent : 'transparent'}
            size={16}
          />
          <Text
            className={`text-sm font-medium ${filters.favoritesOnly ? 'text-on-accent' : 'text-text'}`}
          >
            {t('journal.favoritesOnly')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showFilters }}
          onPress={() => setShowFilters((shown) => !shown)}
          className={`min-h-10 flex-row items-center gap-2 rounded-full border px-4 ${
            filterCount > 0 ? 'border-accent bg-accent' : 'border-border bg-surface'
          }`}
        >
          <SlidersHorizontal color={filterCount > 0 ? colors.onAccent : colors.text} size={16} />
          <Text
            className={`text-sm font-medium ${filterCount > 0 ? 'text-on-accent' : 'text-text'}`}
          >
            {filterCount > 0
              ? t('journal.filtersActive', { count: filterCount })
              : t('journal.filters')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(order === 'desc' ? 'journal.sortNewest' : 'journal.sortOldest')}
          onPress={() => setOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
          className="min-h-10 flex-row items-center gap-2 rounded-full border border-border bg-surface px-4"
        >
          <ArrowDownUp color={colors.text} size={16} />
          <Text className="text-sm font-medium text-text">
            {t(order === 'desc' ? 'journal.sortNewest' : 'journal.sortOldest')}
          </Text>
        </Pressable>
      </View>

      {showFilters ? (
        <View>
          <EntryFilters value={filters} onChange={setFilters} tags={allTags} />
          {filtered ? (
            <View className="mb-2 flex-row">
              <Chip
                role="button"
                label={t('journal.clearFilters')}
                selected={false}
                onPress={() => setFilters(EMPTY_FILTERS)}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {entries?.length === 0 ? (
        <EmptyState
          message={t(
            filters.favoritesOnly && filterCount === 0
              ? 'journal.favoritesEmpty'
              : filtered
                ? 'journal.noMatches'
                : 'journal.empty',
          )}
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(entry) => entry.id}
          stickySectionHeadersEnabled
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.muted}
              colors={[colors.accent]}
            />
          }
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              className="bg-background pb-1 pt-3 text-sm font-semibold text-muted"
            >
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => <EntryRow entry={item} tags={entryTags.get(item.id)} />}
        />
      )}
    </Screen>
  );
}
