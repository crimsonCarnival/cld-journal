'use client';

import { localDateOf } from '@journal/core';
import {
  listTags,
  searchEntries,
  tagsForEntries,
  type EntrySummary,
  type Tag,
} from '@journal/data';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EntryFilters } from '@/components/entry-filters';
import { EntryRow } from '@/components/entry-row';
import { EmptyState, Screen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { afterPendingSaves } from '@/data/pending-saves';
import { useReloadKey } from '@/data/use-reload-key';
import { activeFilterCount, EMPTY_FILTERS, toEntryFilter, type FilterState } from '@/lib/filters';
import { deviceTimeZone } from '@/lib/format';

/** Wait for a pause in typing before querying. */
const DEBOUNCE_MS = 250;

type Results =
  { state: 'error' } | { state: 'done'; entries: EntrySummary[]; tags: Map<string, Tag[]> };

/** Full-text search of this browser's copy of the journal (works offline), as on mobile. */
export function SearchScreen() {
  const { t } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  // The last finished search stays on screen while the next one runs,
  // instead of flashing a spinner on every keystroke.
  const [results, setResults] = useState<Results | null>(null);
  const filtersId = useId();

  useEffect(() => {
    if (data) void listTags(data.db).then(setAllTags, () => undefined);
  }, [data, reloadKey]);

  useEffect(() => {
    if (!data || !query.trim()) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          await afterPendingSaves().catch(() => undefined);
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
  }, [data, query, filters, reloadKey]);

  const filterCount = activeFilterCount(filters) + (filters.favoritesOnly ? 1 : 0);

  return (
    <Screen title={t('tabs.search')}>
      <div className="flex items-center gap-2">
        <label className="flex min-h-12 flex-1 items-center gap-2 rounded-full border border-border-strong bg-surface/70 px-4 focus-within:border-accent">
          <Search size={20} aria-hidden className="shrink-0 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            autoComplete="off"
            spellCheck={false}

            autoFocus
            className="min-w-0 flex-1 bg-transparent font-body text-lg text-text outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('common.clear')}
              title={t('common.clear')}
              className="flex size-8 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-secondary"
            >
              <X size={18} aria-hidden />
            </button>
          ) : null}
        </label>
        <button
          type="button"
          aria-expanded={showFilters}
          aria-controls={filtersId}
          aria-label={
            filterCount > 0
              ? t('journal.filtersActive', { count: filterCount })
              : t('journal.filters')
          }
          title={t('journal.filters')}
          onClick={() => setShowFilters((shown) => !shown)}
          className={`relative flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full border ${
            filterCount > 0
              ? 'border-accent bg-accent text-on-accent'
              : 'border-border-strong text-text hover:bg-secondary'
          }`}
        >
          <SlidersHorizontal size={20} aria-hidden />
        </button>
      </div>

      {showFilters ? (
        <div id={filtersId} className="mt-3">
          <EntryFilters value={filters} onChange={setFilters} tags={allTags} withFavorites />
        </div>
      ) : null}

      {!query.trim() ? (
        <EmptyState message={t('search.hint')} />
      ) : !results ? (
        <p role="status" className="py-8 text-center font-body text-muted">
          {t('search.loading')}
        </p>
      ) : results.state === 'error' ? (
        <EmptyState message={t('search.error')} />
      ) : results.entries.length === 0 ? (
        <EmptyState message={t('search.empty')} />
      ) : (
        <div className="mt-3">
          {results.entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} tags={results.tags.get(entry.id)} lead="date" />
          ))}
        </div>
      )}
    </Screen>
  );
}
