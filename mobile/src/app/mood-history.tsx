import { addDays, localDateOf, MOOD_KEYS, type EmotionKey, type MoodLevel } from '@journal/core';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/chip';
import { MOOD_ICONS } from '@/components/entry-details';
import { toEntryFilter, EMPTY_FILTERS, type Period } from '@/components/entry-filters';
import { BackHeader } from '@/components/screen';
import { deviceTimeZone, formatShortDate, weekdayInitials, weekStartFor } from '@/lib/format';
import { useData } from '@/services/data-provider';
import { emotionCounts } from '@/storage/emotions';
import { daySummaries, moodCounts, type DaySummary } from '@/storage/entries';
import { useTheme } from '@/theme/theme-provider';

/**
 * Below this many entries with a mood, a distribution says more about chance
 * than about the person, so the screen shows a gentle note instead.
 * Assumption: 5. Spec §16 only says "when sufficient data exists".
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

export default function MoodHistoryScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [period, setPeriod] = useState<Period>('month');
  const [stats, setStats] = useState<Stats | null>(null);

  useFocusEffect(
    useCallback(() => {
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
    }, [data, period]),
  );

  const total = stats ? LEVELS.reduce((sum, level) => sum + stats.moods[level], 0) : 0;
  const weekdays = weekdayInitials(i18n.language, weekStartFor(i18n.language));
  const weekdayOf = (date: string) => {
    // Index into weekdays, which start at the locale's first day of the week.
    const day = new Date(`${date}T12:00:00Z`).getUTCDay();
    return weekdays[(day - weekStartFor(i18n.language) + 7) % 7];
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <BackHeader title={t('moodHistory.title')} />
      <ScrollView className="px-4">
        <View accessibilityRole="radiogroup" className="mb-4 mt-2 flex-row flex-wrap gap-2">
          {PERIODS.map((p) => (
            <Chip
              key={p}
              role="radio"
              label={t(`journal.period.${p}`)}
              selected={period === p}
              onPress={() => setPeriod(p)}
            />
          ))}
        </View>

        {!stats ? null : total < MIN_MOOD_ENTRIES ? (
          <Text className="py-6 text-base text-muted">{t('moodHistory.notEnough')}</Text>
        ) : (
          <>
            <Text accessibilityRole="header" className="mb-2 text-lg font-semibold text-text">
              {t('moodHistory.distribution')}
            </Text>
            {LEVELS.map((level) => {
              const Icon = MOOD_ICONS[level];
              const count = stats.moods[level];
              const percent = Math.round((count / total) * 100);
              const label = t(`mood.${MOOD_KEYS[level]}`);
              return (
                <View
                  key={level}
                  accessible
                  accessibilityLabel={t('moodHistory.bar', { label, count, percent })}
                  className="mb-2 flex-row items-center gap-2"
                >
                  <Icon color={colors.text} size={20} />
                  <Text className="w-28 text-sm text-text" numberOfLines={1}>
                    {label}
                  </Text>
                  <View className="h-3 flex-1 overflow-hidden rounded-full bg-secondary">
                    <View
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${percent}%` }}
                    />
                  </View>
                  <Text className="w-10 text-right text-sm text-muted">{count}</Text>
                </View>
              );
            })}

            <Text accessibilityRole="header" className="mb-2 mt-6 text-lg font-semibold text-text">
              {t('moodHistory.emotions')}
            </Text>
            {stats.emotions.length === 0 ? (
              <Text className="text-sm text-muted">{t('moodHistory.noEmotions')}</Text>
            ) : (
              <View className="flex-row flex-wrap gap-2">
                {stats.emotions.map(({ key, count }) => (
                  <View
                    key={key}
                    className="min-h-9 flex-row items-center gap-1 rounded-full border border-border bg-surface px-3"
                  >
                    <Text className="text-sm text-text">{t(`emotion.${key}`)}</Text>
                    <Text className="text-sm text-muted">{count}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {stats ? (
          <>
            <Text accessibilityRole="header" className="mb-2 mt-6 text-lg font-semibold text-text">
              {t('moodHistory.recent')}
            </Text>
            <View className="mb-6 flex-row justify-between">
              {stats.recent.map(({ date, summary }) => {
                const mood = summary?.latestMood ?? null;
                const Icon = mood ? MOOD_ICONS[mood] : null;
                return (
                  <View
                    key={date}
                    accessible
                    accessibilityLabel={`${formatShortDate(date, i18n.language)}: ${mood ? t(`mood.${MOOD_KEYS[mood]}`) : t('moodHistory.noMood')}`}
                    className="items-center gap-1"
                  >
                    <View className="h-5 items-center justify-center">
                      {Icon ? (
                        <Icon color={colors.text} size={18} />
                      ) : (
                        <View className="size-1.5 rounded-full bg-border" />
                      )}
                    </View>
                    <Text className="text-[10px] text-muted">{weekdayOf(date)}</Text>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
