'use client';

import { localDateOf } from '@journal/core';
import { listEntries, listTags, tagsForEntries, type EntrySummary, type Tag } from '@journal/data';
import { ArrowDownUp, SlidersHorizontal, Star } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DateMark } from '@/components/date-mark';
import { EntryFilters } from '@/components/entry-filters';
import { EntryRow } from '@/components/entry-row';
import { EmptyState, Screen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { afterPendingSaves } from '@/data/pending-saves';
import { useReloadKey } from '@/data/use-reload-key';
import { activeFilterCount, EMPTY_FILTERS, toEntryFilter, type FilterState } from '@/lib/filters';
import { deviceTimeZone } from '@/lib/format';
import { groupByDay } from '@/lib/group-by-day';

const PAGE = 30;

const pill = (on: boolean) =>
  `flex min-h-12 cursor-pointer items-center gap-2 rounded-full border px-4 font-label text-sm ${
    on
      ? 'border-accent bg-accent text-on-accent'
      : 'border-border-strong text-text hover:bg-secondary'
  }`;

/** Mobile's journal tab: entries by day, newest first, with favorites and filters. */
export function JournalScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [entries, setEntries] = useState<EntrySummary[] | null>(null);
  const [entryTags, setEntryTags] = useState<Map<string, Tag[]>>(new Map());
  const [hasMore, setHasMore] = useState(false);
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const filtersId = useId();
  const favoritesOnly = filters.favoritesOnly;

  const query = useMemo(
    () => ({ ...toEntryFilter(filters, localDateOf(new Date(), deviceTimeZone())), order }),
    [filters, order],
  );

  useEffect(() => {
    if (data) void listTags(data.db).then(setAllTags, () => undefined);
  }, [data, reloadKey]);

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void (async () => {
      // Returning from the editor: let its last save land before reading.
      await afterPendingSaves().catch(() => undefined);
      const page = await listEntries(data.db, { ...query, limit: PAGE });
      const tags = await tagsForEntries(
        data.db,
        page.map((e) => e.id),
      );
      if (cancelled) return;
      setEntries(page);
      setHasMore(page.length === PAGE);
      setEntryTags(tags);
    })();
    return () => {
      cancelled = true;
    };
  }, [data, query, reloadKey]);

  // The sentinel can intersect again before the previous page arrives;
  // without this guard the same page would be appended twice.
  const loadingMore = useRef(false);
  const loadMore = useCallback(async () => {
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
  }, [data, entries, hasMore, query]);

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver((seen) => {
      if (seen.some((s) => s.isIntersecting)) void loadMore();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  const sections = useMemo(() => groupByDay(entries ?? []), [entries]);
  const filterCount = activeFilterCount(filters);
  const filtered = filterCount > 0 || favoritesOnly;

  return (
    <Screen title={t('tabs.journal')}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={favoritesOnly}
          onClick={() => setFilters((f) => ({ ...f, favoritesOnly: !f.favoritesOnly }))}
          className={pill(favoritesOnly)}
        >
          <Star
            size={16}
            aria-hidden
            className={favoritesOnly ? 'fill-on-accent' : 'fill-transparent'}
          />
          {t('journal.favoritesOnly')}
        </button>
        <button
          type="button"
          onClick={() => setOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
          className={pill(false)}
        >
          <ArrowDownUp size={16} aria-hidden />
          {t(order === 'desc' ? 'journal.sortNewest' : 'journal.sortOldest')}
        </button>
        <button
          type="button"
          aria-expanded={showFilters}
          aria-controls={filtersId}
          onClick={() => setShowFilters((shown) => !shown)}
          className={pill(filterCount > 0)}
        >
          <SlidersHorizontal size={16} aria-hidden />
          {filterCount > 0
            ? t('journal.filtersActive', { count: filterCount })
            : t('journal.filters')}
        </button>
        {filtered ? (
          <button
            type="button"
            onClick={() => setFilters(EMPTY_FILTERS)}
            className="min-h-12 cursor-pointer rounded-full px-3 font-label text-sm text-accent hover:bg-secondary"
          >
            {t('journal.clearFilters')}
          </button>
        ) : null}
      </div>
      {showFilters ? (
        <div id={filtersId} className="mb-2">
          <EntryFilters value={filters} onChange={setFilters} tags={allTags} />
        </div>
      ) : null}

      {entries?.length === 0 ? (
        <EmptyState
          message={t(
            filterCount > 0
              ? 'journal.noMatches'
              : favoritesOnly
                ? 'journal.favoritesEmpty'
                : 'journal.empty',
          )}
        />
      ) : (
        sections.map((section) => (
          <section key={section.date}>
            <div className="pb-1 pt-6">
              <DateMark date={section.date} language={i18n.language} />
            </div>
            {section.data.map((entry) => (
              <EntryRow key={entry.id} entry={entry} tags={entryTags.get(entry.id)} />
            ))}
          </section>
        ))
      )}
      <div ref={sentinel} className="h-8" />
    </Screen>
  );
}
