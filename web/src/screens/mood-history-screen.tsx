'use client';

import { addDays, localDateOf, MOOD_KEYS, type EmotionKey, type MoodLevel } from '@journal/core';
import { daySummaries, emotionCounts, moodCounts, type DaySummary } from '@journal/data';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Chip } from '@/components/chip';
import { MOOD_ICONS } from '@/components/entry-row';
import { SectionTitle, SubScreen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { useReloadKey } from '@/data/use-reload-key';
import { EMPTY_FILTERS, toEntryFilter, type Period } from '@/lib/filters';
import { deviceTimeZone, formatShortDate, weekdayInitials, weekStartFor } from '@/lib/format';

/**
 * Below this many entries with a mood, a distribution says more about chance
 * than about the person, so the screen shows a gentle note instead (mobile's
 * threshold).
 */
const MIN_MOOD_ENTRIES = 5;
const RECENT_DAYS = 14;
const PERIODS: Period[] = ['month', 'year', 'all'];
const LEVELS: MoodLevel[] = [5, 4, 3, 2, 1];

type Stats = {
  moods: Record<MoodLevel, number>;
  emotions: { key: EmotionKey; count: number }[];
  recent: { date: string; summary: DaySummary | undefined }[];
};

/** How moods and emotions have been lately. Shown only once there is enough to show. */
export function MoodHistoryScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [period, setPeriod] = useState<Period>('month');
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void (async () => {
      const today = localDateOf(new Date(), deviceTimeZone());
      const filter = toEntryFilter({ ...EMPTY_FILTERS, period }, today);
      const from = addDays(today, -(RECENT_DAYS - 1));
      const [moods, emotions, days] = await Promise.all([
        moodCounts(data.db, filter),
        emotionCounts(data.db, filter),
        daySummaries(data.db, from, today),
      ]);
      const recent = Array.from({ length: RECENT_DAYS }, (_, i) => {
        const date = addDays(from, i);
        return { date, summary: days.get(date) };
      });
      if (!cancelled) setStats({ moods, emotions, recent });
    })();
    return () => {
      cancelled = true;
    };
  }, [data, period, reloadKey]);

  const total = stats ? LEVELS.reduce((sum, level) => sum + stats.moods[level], 0) : 0;
  const weekStart = weekStartFor(i18n.language);
  const weekdays = weekdayInitials(i18n.language, weekStart);
  const weekdayOf = (date: string) =>
    weekdays[(new Date(`${date}T12:00:00Z`).getUTCDay() - weekStart + 7) % 7];

  return (
    <SubScreen title={t('moodHistory.title')}>
      <div
        role="radiogroup"
        aria-label={t('journal.period.label')}
        className="mb-2 flex flex-wrap gap-2"
      >
        {PERIODS.map((p) => (
          <Chip
            key={p}
            role="radio"
            label={t(`journal.period.${p}`)}
            selected={period === p}
            onClick={() => setPeriod(p)}
          />
        ))}
      </div>

      {!stats ? null : total < MIN_MOOD_ENTRIES ? (
        <p className="py-6 font-body text-base text-muted">{t('moodHistory.notEnough')}</p>
      ) : (
        <>
          <SectionTitle>{t('moodHistory.distribution')}</SectionTitle>
          <ul className="flex flex-col gap-2">
            {LEVELS.map((level) => {
              const Icon = MOOD_ICONS[level];
              const count = stats.moods[level];
              const percent = Math.round((count / total) * 100);
              const label = t(`mood.${MOOD_KEYS[level]}`);
              return (
                <li
                  key={level}
                  aria-label={t('moodHistory.bar', { label, count, percent })}
                  className="flex items-center gap-3"
                >
                  <Icon size={20} aria-hidden className="shrink-0 text-text" />
                  <span aria-hidden className="w-32 truncate font-body text-sm text-text">
                    {label}
                  </span>
                  <span
                    aria-hidden
                    className="h-3 flex-1 overflow-hidden rounded-full bg-secondary"
                  >
                    <span
                      className="block h-full rounded-full bg-accent"
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                  <span aria-hidden className="w-10 text-right font-body text-sm text-muted">
                    {count}
                  </span>
                </li>
              );
            })}
          </ul>

          <SectionTitle>{t('moodHistory.emotions')}</SectionTitle>
          {stats.emotions.length === 0 ? (
            <p className="font-body text-sm text-muted">{t('moodHistory.noEmotions')}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {stats.emotions.map(({ key, count }) => (
                <li
                  key={key}
                  className="flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 font-body text-sm"
                >
                  <span className="text-text">{t(`emotion.${key}`)}</span>
                  <span className="text-muted">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {stats ? (
        <>
          <SectionTitle>{t('moodHistory.recent')}</SectionTitle>
          <ol className="mb-8 grid grid-cols-7 gap-y-3 sm:grid-cols-14">
            {stats.recent.map(({ date, summary }) => {
              const mood = summary?.latestMood ?? null;
              const Icon = mood ? MOOD_ICONS[mood] : null;
              return (
                <li
                  key={date}
                  aria-label={`${formatShortDate(date, i18n.language)}: ${
                    mood ? t(`mood.${MOOD_KEYS[mood]}`) : t('moodHistory.noMood')
                  }`}
                  className="flex flex-col items-center gap-1"
                >
                  <span aria-hidden className="flex h-5 items-center justify-center text-text">
                    {Icon ? (
                      <Icon size={18} />
                    ) : (
                      <span className="size-1.5 rounded-full bg-border" />
                    )}
                  </span>
                  <span aria-hidden className="font-body text-[10px] text-muted">
                    {weekdayOf(date)}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </SubScreen>
  );
}
