import { MOOD_KEYS, type PreviewBlock } from '@journal/core';
import { router } from 'expo-router';
import { Star } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { MOOD_ICONS } from '@/components/entry-details';
import { formatEntryTime, formatShortDate, formatWeekday } from '@/lib/format';
import type { EntrySummary } from '@/storage/entries';
import type { Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

type Props = {
  entry: EntrySummary;
  tags?: Tag[];
  /**
   * What the date column shows. Lists grouped under a day heading only need the
   * time; the others say which day.
   */
  lead?: 'time' | 'day' | 'weekday' | 'date';
};

/** The preview as one run of native text: blocks flow inline, marks keep their style. */
function RichPreview({ blocks }: { blocks: PreviewBlock[] }) {
  return (
    <Text numberOfLines={2} className="mt-1 font-body text-base text-muted">
      {blocks.map((block, b) => (
        <Text key={b} className={block.kind === 'heading' ? 'font-label text-text' : undefined}>
          {b > 0 ? '  ' : ''}
          {block.kind === 'listItem' ? '• ' : ''}
          {block.runs.map((run, r) => (
            <Text
              key={r}
              style={{
                // One Source Serif weight is loaded: bold is synthesized where the platform can.
                fontWeight: run.bold ? 'bold' : undefined,
                fontStyle: run.italic || block.kind === 'quote' ? 'italic' : undefined,
                textDecorationLine:
                  run.underline && run.strike
                    ? 'underline line-through'
                    : run.underline
                      ? 'underline'
                      : run.strike
                        ? 'line-through'
                        : undefined,
              }}
            >
              {run.text}
            </Text>
          ))}
        </Text>
      ))}
    </Text>
  );
}

/** One entry in a list: title or preview, time, mood, tags and favorite. */
export function EntryRow({ entry, tags = [], lead = 'time' }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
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
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/entry/[id]', params: { id: entry.id } })}
      className="min-h-12 flex-row gap-3 border-b border-border py-4 active:bg-secondary"
    >
      <View className="w-14 items-center">
        {lead === 'time' ? null : (
          <Text className="font-title text-[28px] leading-[32px] text-accent">{day}</Text>
        )}
        <Text className="text-center font-body text-xs capitalize text-muted">{under}</Text>
      </View>
      <View className="flex-1">
        <View className="flex-row items-center gap-2">
          <Text numberOfLines={1} className="flex-1 font-title text-xl text-text">
            {heading}
          </Text>
          {entry.isFavorite ? (
            <Star
              accessibilityLabel={t('journal.favorite')}
              color={colors.accent}
              fill={colors.accent}
              size={16}
            />
          ) : null}
          {entry.mood ? (
            <MoodIcon
              accessibilityLabel={t(`mood.${MOOD_KEYS[entry.mood]}`)}
              color={colors.muted}
              size={18}
            />
          ) : null}
        </View>
        {preview.length > 0 ? <RichPreview blocks={preview} /> : null}
        {tags.length > 0 ? (
          <Text numberOfLines={1} className="mt-1 font-body text-xs text-muted">
            {tags.map((tag) => `#${tag.name}`).join('  ')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
