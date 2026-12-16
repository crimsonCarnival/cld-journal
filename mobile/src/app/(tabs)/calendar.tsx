import { addMonths, localDateOf, monthGrid } from '@journal/core';
import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { MOOD_ICONS } from '@/components/entry-details';
import { EntryRow } from '@/components/entry-row';
import { Screen } from '@/components/screen';
import {
  deviceTimeZone,
  formatDayHeading,
  formatMonth,
  weekdayInitials,
  weekStartFor,
} from '@/lib/format';
import { useData } from '@/services/data-provider';
import { daySummaries, listEntries, type DaySummary, type EntrySummary } from '@/storage/entries';
import { tagsForEntries, type Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

export default function CalendarScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const data = useData();

  const today = localDateOf(new Date(), deviceTimeZone());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [days, setDays] = useState<Map<string, DaySummary>>(new Map());
  const [dayEntries, setDayEntries] = useState<EntrySummary[]>([]);
  const [dayTags, setDayTags] = useState<Map<string, Tag[]>>(new Map());

  const weekStart = weekStartFor(i18n.language);
  const grid = useMemo(() => monthGrid(month, weekStart), [month, weekStart]);
  const weekdays = useMemo(
    () => weekdayInitials(i18n.language, weekStart),
    [i18n.language, weekStart],
  );

  useFocusEffect(
    useCallback(() => {
      if (!data) return;
      let cancelled = false;
      void (async () => {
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
    }, [data, month, selected]),
  );

  const goToToday = () => {
    setMonth(today.slice(0, 7));
    setSelected(today);
  };

  return (
    <Screen title={t('tabs.calendar')}>
      <ScrollView>
        <View className="mb-2 flex-row items-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('calendar.previousMonth')}
            onPress={() => setMonth((m) => addMonths(m, -1))}
            className="size-11 items-center justify-center rounded-full active:bg-secondary"
          >
            <ChevronLeft color={colors.text} size={22} />
          </Pressable>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            className="flex-1 text-center text-lg font-semibold capitalize text-text"
          >
            {formatMonth(month, i18n.language)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('calendar.nextMonth')}
            onPress={() => setMonth((m) => addMonths(m, 1))}
            className="size-11 items-center justify-center rounded-full active:bg-secondary"
          >
            <ChevronRight color={colors.text} size={22} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={goToToday}
            className="ml-1 min-h-9 justify-center rounded-full border border-border px-3 active:bg-secondary"
          >
            <Text className="text-sm text-text">{t('calendar.today')}</Text>
          </Pressable>
        </View>

        <View className="flex-row" importantForAccessibility="no-hide-descendants">
          {weekdays.map((initial, i) => (
            <Text key={i} className="w-[14.2857%] text-center text-xs font-medium text-muted">
              {initial}
            </Text>
          ))}
        </View>

        <View className="mt-1 flex-row flex-wrap">
          {grid.map((date, i) => {
            if (!date) return <View key={`pad-${i}`} className="h-14 w-[14.2857%]" />;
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
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: isSelected }}
                onPress={() => setSelected(date)}
                className="h-14 w-[14.2857%] items-center justify-center p-0.5"
              >
                <View
                  className={`size-full items-center justify-center rounded-lg ${
                    isSelected ? 'bg-accent' : isToday ? 'border border-accent' : ''
                  }`}
                >
                  <Text
                    className={`text-sm ${isSelected ? 'font-semibold text-on-accent' : 'text-text'}`}
                  >
                    {Number(date.slice(8))}
                  </Text>
                  <View className="h-4 flex-row items-center gap-0.5">
                    {MoodIcon ? (
                      <MoodIcon color={isSelected ? colors.onAccent : colors.muted} size={12} />
                    ) : summary ? (
                      <View
                        className={`size-1.5 rounded-full ${isSelected ? 'bg-on-accent' : 'bg-muted'}`}
                      />
                    ) : null}
                    {summary && summary.count > 1 ? (
                      <Text
                        className={`text-[10px] ${isSelected ? 'text-on-accent' : 'text-muted'}`}
                      >
                        {summary.count}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Text
          accessibilityRole="header"
          className="mt-4 text-base font-semibold capitalize text-text"
        >
          {formatDayHeading(selected, i18n.language)}
        </Text>
        {dayEntries.length === 0 ? (
          <Text className="py-3 text-sm text-muted">{t('calendar.emptyDay')}</Text>
        ) : (
          dayEntries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} tags={dayTags.get(entry.id)} />
          ))
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/entry/new', params: { date: selected } })}
          className="my-4 min-h-12 flex-row items-center justify-center gap-2 rounded-lg bg-accent px-4 active:opacity-80"
        >
          <Plus color={colors.onAccent} size={18} />
          <Text className="text-base font-semibold text-on-accent">
            {t('calendar.newEntryForDay')}
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
