'use client';

import { addMonths, localDateOf, monthGrid } from '@journal/core';
import {
  daySummaries,
  listEntries,
  tagsForEntries,
  type DaySummary,
  type EntrySummary,
  type Tag,
} from '@journal/data';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { paths } from '@/app-shell/routes';
import { DateMark } from '@/components/date-mark';
import { EntryRow, MOOD_ICONS } from '@/components/entry-row';
import { Screen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { afterPendingSaves } from '@/data/pending-saves';
import { useReloadKey } from '@/data/use-reload-key';
import {
  deviceTimeZone,
  formatDayHeading,
  formatMonth,
  weekdayInitials,
  weekStartFor,
} from '@/lib/format';

/** A month at a glance, each day marked with its latest mood; below, that day's entries. */
export function CalendarScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();

  const today = localDateOf(new Date(), deviceTimeZone());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [days, setDays] = useState<Map<string, DaySummary>>(new Map());
  const [dayEntries, setDayEntries] = useState<EntrySummary[] | null>(null);
  const [dayTags, setDayTags] = useState<Map<string, Tag[]>>(new Map());

  const weekStart = weekStartFor(i18n.language);
  const grid = useMemo(() => monthGrid(month, weekStart), [month, weekStart]);
  const weekdays = useMemo(
    () => weekdayInitials(i18n.language, weekStart),
    [i18n.language, weekStart],
  );

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void (async () => {
      await afterPendingSaves().catch(() => undefined);
      const [summaries, entries] = await Promise.all([
        daySummaries(data.db, `${month}-01`, `${month}-31`),
        listEntries(data.db, { fromDate: selected, toDate: selected, order: 'asc', limit: 100 }),
      ]);
      const tags = await tagsForEntries(
        data.db,
        entries.map((e) => e.id),
      );
      if (cancelled) return;
      setDays(summaries);
      setDayEntries(entries);
      setDayTags(tags);
    })();
    return () => {
      cancelled = true;
    };
  }, [data, month, selected, reloadKey]);

  const pick = (date: string) => {
    setSelected(date);
    setMonth(date.slice(0, 7));
  };

  const roundButton =
    'flex size-11 cursor-pointer items-center justify-center rounded-full text-text hover:bg-secondary';

  return (
    <Screen title={t('tabs.calendar')}>
      <div className="rounded-[28px] border border-glass-edge bg-glass p-3 backdrop-blur-xl sm:p-4">
        <div className="mb-2 flex items-center">
          <button
            type="button"
            aria-label={t('calendar.previousMonth')}
            title={t('calendar.previousMonth')}
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className={roundButton}
          >
            <ChevronLeft size={22} aria-hidden />
          </button>
          <h2
            aria-live="polite"
            className="flex-1 text-center font-title text-xl capitalize text-text"
          >
            {formatMonth(month, i18n.language)}
          </h2>
          <button
            type="button"
            aria-label={t('calendar.nextMonth')}
            title={t('calendar.nextMonth')}
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className={roundButton}
          >
            <ChevronRight size={22} aria-hidden />
          </button>
        </div>

        <div aria-hidden className="grid grid-cols-7">
          {weekdays.map((initial, i) => (
            <span key={i} className="py-1 text-center font-body text-sm text-muted">
              {initial}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {grid.map((date, i) => {
            if (!date) return <span key={`pad-${i}`} />;
            const summary = days.get(date);
            const isSelected = date === selected;
            const isToday = date === today;
            const MoodIcon = summary?.latestMood ? MOOD_ICONS[summary.latestMood] : null;
            const label = [
              formatDayHeading(date, i18n.language),
              summary ? t('calendar.entryCount', { count: summary.count }) : null,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <button
                key={date}
                type="button"
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => setSelected(date)}
                className={`flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl border transition-colors ${
                  isSelected
                    ? 'border-accent bg-accent text-on-accent'
                    : isToday
                      ? 'border-accent text-text hover:bg-secondary'
                      : 'border-transparent text-text hover:bg-secondary'
                }`}
              >
                <span className="font-body text-base">{Number(date.slice(8))}</span>
                <span
                  className={`flex min-h-4 items-center gap-0.5 ${isSelected ? 'text-on-accent' : 'text-muted'}`}
                >
                  {MoodIcon ? (
                    <MoodIcon size={13} aria-hidden />
                  ) : summary ? (
                    <span
                      className={`size-1.5 rounded-full ${isSelected ? 'bg-on-accent' : 'bg-muted'}`}
                    />
                  ) : null}
                  {summary && summary.count > 1 ? (
                    <span className="font-body text-[10px]">{summary.count}</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-1 mt-5 flex items-center justify-between gap-2">
        <DateMark date={selected} language={i18n.language} />
        {selected !== today ? (
          <button
            type="button"
            onClick={() => pick(today)}
            className="min-h-10 shrink-0 cursor-pointer rounded-full border border-border-strong px-4 font-label text-sm text-text hover:bg-secondary"
          >
            {t('calendar.today')}
          </button>
        ) : null}
      </div>
      {dayEntries?.length === 0 ? (
        <p className="py-3 font-body text-sm text-muted">{t('calendar.emptyDay')}</p>
      ) : (
        dayEntries?.map((entry) => (
          <EntryRow key={entry.id} entry={entry} tags={dayTags.get(entry.id)} />
        ))
      )}
      <AppLink
        href={paths.newEntryOn(selected)}
        className="my-5 flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent px-5 font-label text-base text-on-accent hover:opacity-90"
      >
        <Plus size={18} aria-hidden />
        {t('calendar.newEntryForDay')}
      </AppLink>
    </Screen>
  );
}
