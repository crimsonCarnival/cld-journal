import { localDateOf } from '@journal/core';
import { router, useFocusEffect } from 'expo-router';
import { PenLine } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { DateMark } from '@/components/date-mark';
import { EntryRow } from '@/components/entry-row';
import { Screen } from '@/components/screen';
import { deviceTimeZone } from '@/lib/format';
import { useData } from '@/services/data-provider';
import { listEntries, type EntrySummary } from '@/storage/entries';
import { tagsForEntries, type Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

const RECENT = 5;

type Home = { today: EntrySummary[]; recent: EntrySummary[]; tags: Map<string, Tag[]> };

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [home, setHome] = useState<Home | null>(null);
  const todayDate = localDateOf(new Date(), deviceTimeZone());

  useFocusEffect(
    useCallback(() => {
      if (!data) return;
      let cancelled = false;
      void (async () => {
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
    }, [data, todayDate]),
  );

  return (
    <Screen>
      <ScrollView contentContainerClassName="pb-8">
        <View className="pt-6">
          <DateMark date={todayDate} language={i18n.language} size="large" />
        </View>

        <Text accessibilityRole="header" className="mb-2 mt-6 font-title text-2xl text-text">
          {t('home.today')}
        </Text>
        {home?.today.length ? (
          home.today.map((entry) => (
            <EntryRow key={entry.id} entry={entry} tags={home.tags.get(entry.id)} lead="day" />
          ))
        ) : (
          <Text className="font-body mt-2 text-base text-muted">
            {home ? t('home.emptyToday') : ''}
          </Text>
        )}

        <Text accessibilityRole="header" className="mb-2 mt-6 font-title text-2xl text-text">
          {t('home.recent')}
        </Text>
        {home?.recent.length ? (
          home.recent.map((entry) => (
            <EntryRow key={entry.id} entry={entry} tags={home.tags.get(entry.id)} lead="weekday" />
          ))
        ) : (
          <Text className="font-body mt-2 text-base text-muted">
            {home ? t('home.emptyRecent') : ''}
          </Text>
        )}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/entry/new')}
        className="mb-3 min-h-14 flex-row items-center gap-2 self-end rounded-full bg-accent px-6 active:opacity-80"
      >
        <PenLine color={colors.onAccent} size={20} />
        <Text className="font-label text-base text-on-accent">{t('home.newEntry')}</Text>
      </Pressable>
    </Screen>
  );
}
