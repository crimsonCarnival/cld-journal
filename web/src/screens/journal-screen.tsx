'use client';

import { listEntries, tagsForEntries, type EntrySummary, type Tag } from '@journal/data';
import { ArrowDownUp, Star } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DateMark } from '@/components/date-mark';
import { EntryRow } from '@/components/entry-row';
import { EmptyState, Screen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { afterPendingSaves } from '@/data/pending-saves';
import { useReloadKey } from '@/data/use-reload-key';
import { groupByDay } from '@/lib/group-by-day';

const PAGE = 30;

const pill = (on: boolean) =>
  `flex min-h-12 cursor-pointer items-center gap-2 rounded-full border px-4 font-label text-sm ${
    on
      ? 'border-accent bg-accent text-on-accent'
      : 'border-border-strong text-text hover:bg-secondary'
  }`;

/** Mobile's journal tab: entries by day, newest first, favorites toggle. Filters are W2. */
export function JournalScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [entries, setEntries] = useState<EntrySummary[] | null>(null);
  const [entryTags, setEntryTags] = useState<Map<string, Tag[]>>(new Map());
  const [hasMore, setHasMore] = useState(false);
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const query = useMemo(() => ({ order, favoritesOnly }), [order, favoritesOnly]);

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

  return (
    <Screen title={t('tabs.journal')}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={favoritesOnly}
          onClick={() => setFavoritesOnly((on) => !on)}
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
      </div>

      {entries?.length === 0 ? (
        <EmptyState message={t(favoritesOnly ? 'journal.favoritesEmpty' : 'journal.empty')} />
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
