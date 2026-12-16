import { MOOD_KEYS } from '@journal/core';
import { router } from 'expo-router';
import { Star } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { MOOD_ICONS } from '@/components/entry-details';
import { formatEntryTime, formatShortDate } from '@/lib/format';
import type { EntrySummary } from '@/storage/entries';
import type { Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

type Props = {
  entry: EntrySummary;
  tags?: Tag[];
  /** Lists not grouped by day (search) show the date too. */
  showDate?: boolean;
};

/** One entry in a list: title or preview, time, mood, tags and favorite. */
export function EntryRow({ entry, tags = [], showDate = false }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const MoodIcon = MOOD_ICONS[entry.mood ?? 3];
  const time = formatEntryTime(entry.journalAt, entry.entryTimezone, i18n.language);
  // Untitled entries lead with their text instead of a placeholder title.
  const heading = entry.title ?? (entry.contentText.split('\n')[0] || t('journal.untitled'));
  const preview = entry.title
    ? entry.contentText
    : entry.contentText.split('\n').slice(1).join(' ');

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/entry/[id]', params: { id: entry.id } })}
      className="border-b border-border py-4 active:bg-secondary"
    >
      <View className="flex-row items-center gap-2">
        <Text numberOfLines={1} className="flex-1 font-serif text-lg font-semibold text-text">
          {heading}
        </Text>
        {entry.isFavorite ? (
          <Star
            accessibilityLabel={t('journal.favorite')}
            color={colors.muted}
            fill={colors.muted}
            size={16}
          />
        ) : null}
      </View>
      {preview ? (
        <Text numberOfLines={2} className="mt-1 font-serif text-base text-muted">
          {preview}
        </Text>
      ) : null}
      <View className="mt-2 flex-row items-center gap-3">
        {showDate ? (
          <Text className="text-xs text-muted">
            {formatShortDate(entry.entryDate, i18n.language)}
          </Text>
        ) : null}
        <Text className="text-xs text-muted">{time}</Text>
        {entry.mood ? (
          <MoodIcon
            accessibilityLabel={t(`mood.${MOOD_KEYS[entry.mood]}`)}
            color={colors.muted}
            size={16}
          />
        ) : null}
        {tags.length > 0 ? (
          <Text numberOfLines={1} className="flex-1 text-xs text-muted">
            {tags.map((tag) => `#${tag.name}`).join('  ')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
