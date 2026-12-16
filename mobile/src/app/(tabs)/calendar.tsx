import { addMonths, localDateOf, monthGrid } from '@journal/core';
import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { DateMark } from '@/components/date-mark';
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
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View className="border-b border-border pb-2">
          <View className="mb-2 flex-row items-center">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('calendar.previousMonth')}
              onPress={() => setMonth((m) => addMonths(m, -1))}
              className="size-12 items-center justify-center rounded-full active:bg-secondary"
            >
              <ChevronLeft color={colors.text} size={22} />
            </Pressable>
            <Text
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
              className="flex-1 text-center font-title text-xl capitalize text-text"
            >
              {formatMonth(month, i18n.language)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('calendar.nextMonth')}
              onPress={() => setMonth((m) => addMonths(m, 1))}
              className="size-12 items-center justify-center rounded-full active:bg-secondary"
            >
              <ChevronRight color={colors.text} size={22} />
            </Pressable>
          </View>

          <View className="flex-row" importantForAccessibility="no-hide-descendants">
            {weekdays.map((initial, i) => (
              <Text key={i} className="font-body flex-1 text-center text-sm text-muted">
                {initial}
              </Text>
            ))}
          </View>

          {Array.from({ length: grid.length / 7 }, (_, week) => (
            <View key={week} className="flex-row">
              {grid.slice(week * 7, week * 7 + 7).map((date, i) => {
                if (!date) return <View key={`pad-${i}`} className="min-w-0 flex-1" />;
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
                    className="min-w-0 flex-1 p-[2px]"
                  >
                    <View
                      className={`min-h-[50px] flex-1 items-center justify-center rounded-lg border py-1 ${
                        isSelected
                          ? 'bg-accent border-accent'
                          : isToday
                            ? 'border-accent'
                            : 'border-transparent'
                      }`}
                    >
                      <Text
                        className={`font-body text-base ${isSelected ? 'text-on-accent' : 'text-text'}`}
                      >
                        {Number(date.slice(8))}
                      </Text>
                      <View className="min-h-4 max-w-full flex-row items-center gap-[2px]">
                        {MoodIcon ? (
                          <MoodIcon color={isSelected ? colors.onAccent : colors.muted} size={12} />
                        ) : summary ? (
                          <View
                            className={`size-1.5 rounded-full ${isSelected ? 'bg-on-accent' : 'bg-muted'}`}
                          />
                        ) : null}
                        {summary && summary.count > 1 ? (
                          <Text
                            className={`shrink font-body text-[10px] ${isSelected ? 'text-on-accent' : 'text-muted'}`}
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
          ))}
        </View>

        <View className="my-3 flex-row items-center justify-between">
          <View className="flex-1">
            <DateMark date={selected} language={i18n.language} />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={goToToday}
            className="ml-1 min-h-12 justify-center rounded-full border border-border px-3 active:bg-secondary"
          >
            <Text className="font-label text-sm text-text">{t('calendar.today')}</Text>
          </Pressable>
        </View>
        {dayEntries.length === 0 ? (
          <Text className="font-body py-3 text-sm text-muted">{t('calendar.emptyDay')}</Text>
        ) : (
          dayEntries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} tags={dayTags.get(entry.id)} />
          ))
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/entry/new', params: { date: selected } })}
          className="my-4 min-h-12 flex-row items-center justify-center gap-2 rounded-xl bg-accent px-4 active:opacity-80"
        >
          <Plus color={colors.onAccent} size={18} />
          <Text className="font-label text-base text-on-accent">
            {t('calendar.newEntryForDay')}
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
