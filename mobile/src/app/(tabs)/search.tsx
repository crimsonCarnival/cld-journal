import { localDateOf } from '@journal/core';
import { useFocusEffect } from 'expo-router';
import { SlidersHorizontal } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Keyboard, Pressable, TextInput, View } from 'react-native';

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
import { deviceTimeZone } from '@/lib/format';
import { useData } from '@/services/data-provider';
import type { EntrySummary } from '@/storage/entries';
import { searchEntries } from '@/storage/search';
import { listTags, tagsForEntries, type Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

/** Wait for a pause in typing before querying. */
const DEBOUNCE_MS = 250;

type Results =
  { state: 'error' } | { state: 'done'; entries: EntrySummary[]; tags: Map<string, Tag[]> };

export default function SearchScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  // Last finished search. While a new one is pending the old results stay on
  // screen instead of flashing a spinner on every keystroke.
  const [results, setResults] = useState<Results | null>(null);
  // Bumped on focus so edits made in the editor show up when coming back.
  const [generation, setGeneration] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setGeneration((g) => g + 1);
      if (data) void listTags(data.db).then(setAllTags);
    }, [data]),
  );

  useEffect(() => {
    if (!data || !query.trim()) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const filter = toEntryFilter(filters, localDateOf(new Date(), deviceTimeZone()));
          const entries = await searchEntries(data.db, query, filter);
          const tags = await tagsForEntries(
            data.db,
            entries.map((e) => e.id),
          );
          if (!cancelled) setResults({ state: 'done', entries, tags });
        } catch {
          // Nothing logged: the error could quote the user's query.
          if (!cancelled) setResults({ state: 'error' });
        }
      })();
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [data, query, filters, generation]);

  const filterCount = activeFilterCount(filters) + (filters.favoritesOnly ? 1 : 0);

  return (
    <Screen title={t('tabs.search')}>
      <View className="flex-row items-center gap-2">
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('search.placeholder')}
          placeholderTextColor={colors.muted}
          accessibilityLabel={t('search.placeholder')}
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
          className="min-h-12 flex-1 rounded-xl border border-border-strong bg-surface px-3 font-body text-lg text-text"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            filterCount > 0
              ? t('journal.filtersActive', { count: filterCount })
              : t('journal.filters')
          }
          accessibilityState={{ expanded: showFilters }}
          onPress={() => {
            Keyboard.dismiss();
            setShowFilters((shown) => !shown);
          }}
          className={`size-12 items-center justify-center rounded-xl border ${
            filterCount > 0 ? 'border-accent bg-accent' : 'border-border-strong'
          }`}
        >
          <SlidersHorizontal color={filterCount > 0 ? colors.onAccent : colors.text} size={20} />
        </Pressable>
      </View>

      {showFilters ? (
        <View className="mt-2">
          <View className="mb-2 flex-row">
            <Chip
              label={t('journal.favoritesOnly')}
              selected={filters.favoritesOnly}
              onPress={() => setFilters((f) => ({ ...f, favoritesOnly: !f.favoritesOnly }))}
            />
          </View>
          <EntryFilters value={filters} onChange={setFilters} tags={allTags} />
        </View>
      ) : null}

      {!query.trim() ? (
        <EmptyState message={t('search.hint')} />
      ) : !results ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.muted} accessibilityLabel={t('search.loading')} />
        </View>
      ) : results.state === 'error' ? (
        <EmptyState message={t('search.error')} />
      ) : results.entries.length === 0 ? (
        <EmptyState message={t('search.empty')} />
      ) : (
        <FlatList
          className="mt-3"
          data={results.entries}
          keyExtractor={(entry) => entry.id}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => (
            <EntryRow entry={item} tags={results.tags.get(item.id)} lead="date" />
          )}
        />
      )}
    </Screen>
  );
}
