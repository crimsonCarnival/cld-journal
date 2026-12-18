'use client';

import { localDateOf } from '@journal/core';
import { listEntries, tagsForEntries, type EntrySummary, type Tag } from '@journal/data';
import { PenLine } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { paths } from '@/app-shell/routes';
import { DateMark } from '@/components/date-mark';
import { EntryRow } from '@/components/entry-row';
import { Screen, SectionTitle } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { useReloadKey } from '@/data/use-reload-key';
import { deviceTimeZone } from '@/lib/format';
import { afterPendingSaves } from '@/data/pending-saves';

const RECENT = 5;

type Home = { today: EntrySummary[]; recent: EntrySummary[]; tags: Map<string, Tag[]> };

export function HomeScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [home, setHome] = useState<Home | null>(null);
  const todayDate = localDateOf(new Date(), deviceTimeZone());

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void (async () => {
      // Returning from the editor: let its last save land before reading.
      await afterPendingSaves().catch(() => undefined);
      const [today, latest] = await Promise.all([
        listEntries(data.db, { fromDate: todayDate, toDate: todayDate, limit: 50 }),
        // Over-fetch so that today's entries can be left out.
        listEntries(data.db, { limit: 50 }),
      ]);
      const recent = latest.filter((e) => e.entryDate < todayDate).slice(0, RECENT);
      const tags = await tagsForEntries(
        data.db,
        [...today, ...recent].map((e) => e.id),
      );
      if (!cancelled) setHome({ today, recent, tags });
    })();
    return () => {
      cancelled = true;
    };
  }, [data, todayDate, reloadKey]);

  return (
    <Screen>
      <div className="pt-6">
        <DateMark date={todayDate} language={i18n.language} size="large" />
      </div>

      <SectionTitle>{t('home.today')}</SectionTitle>
      {home?.today.length ? (
        home.today.map((entry) => (
          <EntryRow key={entry.id} entry={entry} tags={home.tags.get(entry.id)} lead="day" />
        ))
      ) : (
        <p className="font-body text-base text-muted">{home ? t('home.emptyToday') : ''}</p>
      )}

      <SectionTitle>{t('home.recent')}</SectionTitle>
      {home?.recent.length ? (
        home.recent.map((entry) => (
          <EntryRow key={entry.id} entry={entry} tags={home.tags.get(entry.id)} lead="weekday" />
        ))
      ) : (
        <p className="font-body text-base text-muted">{home ? t('home.emptyRecent') : ''}</p>
      )}

      <div className="sticky bottom-24 mt-8 flex justify-end pb-4 lg:bottom-6">
        <AppLink
          href={paths.newEntry}
          className="flex min-h-14 items-center gap-2 rounded-full bg-accent px-6 font-label text-base text-on-accent hover:opacity-90"
        >
          <PenLine size={20} aria-hidden />
          {t('home.newEntry')}
        </AppLink>
      </div>
    </Screen>
  );
}
