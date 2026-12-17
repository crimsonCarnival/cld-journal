'use client';

import { MOOD_KEYS, type MoodLevel, type PreviewBlock } from '@journal/core';
import type { EntrySummary, Tag } from '@journal/data';
import { Angry, Frown, Laugh, Meh, Smile, Star, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { paths } from '@/app-shell/routes';
import { formatEntryTime, formatShortDate, formatWeekday } from '@/lib/format';

export const MOOD_ICONS: Record<MoodLevel, LucideIcon> = {
  1: Angry,
  2: Frown,
  3: Meh,
  4: Smile,
  5: Laugh,
};

type Props = {
  entry: EntrySummary;
  tags?: Tag[];
  /**
   * What the date column shows. Lists grouped under a day heading only need the
   * time; the others say which day.
   */
  lead?: 'time' | 'day' | 'weekday' | 'date';
};

const runClass = (run: PreviewBlock['runs'][number], quote: boolean) =>
  [
    run.bold ? 'font-bold' : '',
    run.italic || quote ? 'italic' : '',
    run.underline ? 'underline' : '',
    run.strike ? 'line-through' : '',
  ]
    .filter(Boolean)
    .join(' ') || undefined;

/** The preview as one run of text: blocks flow inline, marks keep their style. */
function RichPreview({ blocks }: { blocks: PreviewBlock[] }) {
  return (
    <p className="mt-1 line-clamp-2 font-body text-base text-muted">
      {blocks.map((block, b) => (
        <span key={b} className={block.kind === 'heading' ? 'font-label text-text' : undefined}>
          {b > 0 ? '  ' : ''}
          {block.kind === 'listItem' ? '• ' : ''}
          {block.runs.map((run, r) => (
            <span key={r} className={runClass(run, block.kind === 'quote')}>
              {run.text}
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}

/** One entry in a list: title or preview, time, mood, tags and favorite. */
export function EntryRow({ entry, tags = [], lead = 'time' }: Props) {
  const { t, i18n } = useTranslation();
  const MoodIcon = MOOD_ICONS[entry.mood ?? 3];
  const time = formatEntryTime(entry.journalAt, entry.entryTimezone, i18n.language);
  // Untitled entries lead with their text instead of a placeholder title.
  const firstBlock = entry.preview[0]?.runs
    .map((run) => run.text)
    .join('')
    .trim();
  const heading = entry.title ?? (firstBlock || t('journal.untitled'));
  // Untitled: the first block is the heading, so the preview starts after it.
  const preview = entry.title ? entry.preview : entry.preview.slice(1);

  const day = Number(entry.entryDate.slice(8));
  const under =
    lead === 'weekday'
      ? formatWeekday(entry.entryDate, i18n.language).slice(0, 3)
      : lead === 'date'
        ? formatShortDate(entry.entryDate, i18n.language)
        : time;

  return (
    <AppLink
      href={paths.entry(entry.id)}
      className="flex min-h-12 gap-3 rounded-lg border-b border-border py-4 hover:bg-secondary"
    >
      <span className="flex w-14 shrink-0 flex-col items-center">
        {lead === 'time' ? null : (
          <span className="font-title text-[28px] leading-[32px] text-accent">{day}</span>
        )}
        <span className="text-center font-body text-xs capitalize text-muted">{under}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="flex-1 truncate font-title text-xl text-text">{heading}</span>
          {entry.isFavorite ? (
            <Star
              role="img"
              aria-label={t('journal.favorite')}
              className="shrink-0 fill-accent text-accent"
              size={16}
            />
          ) : null}
          {entry.mood ? (
            <MoodIcon
              role="img"
              aria-label={t(`mood.${MOOD_KEYS[entry.mood]}`)}
              className="shrink-0 text-muted"
              size={18}
            />
          ) : null}
        </span>
        {preview.length > 0 ? <RichPreview blocks={preview} /> : null}
        {tags.length > 0 ? (
          <span className="mt-1 truncate font-body text-xs text-muted">
            {tags.map((tag) => `#${tag.name}`).join('  ')}
          </span>
        ) : null}
      </span>
    </AppLink>
  );
}
