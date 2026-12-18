'use client';

import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { EmptyState, Screen } from '@/components/screen';
import { CalendarScreen } from '@/screens/calendar-screen';
import { DeleteAccountScreen } from '@/screens/delete-account-screen';
import { EntryScreen } from '@/screens/entry-screen';
import { ExportScreen } from '@/screens/export-screen';
import { HomeScreen } from '@/screens/home-screen';
import { JournalScreen } from '@/screens/journal-screen';
import { LockSettingsScreen } from '@/screens/lock-settings-screen';
import { MoodHistoryScreen } from '@/screens/mood-history-screen';
import { SearchScreen } from '@/screens/search-screen';
import { SettingsScreen } from '@/screens/settings-screen';
import { SyncIssuesScreen } from '@/screens/sync-issues-screen';
import { TagsScreen } from '@/screens/tags-screen';
import { TrashScreen } from '@/screens/trash-screen';

import { parseRoute } from './routes';

/** Picks the screen for the current path. */
export function AppScreens() {
  const { t } = useTranslation();
  const route = parseRoute(usePathname());
  switch (route.screen) {
    case 'home':
      return <HomeScreen />;
    case 'journal':
      return <JournalScreen />;
    case 'calendar':
      return <CalendarScreen />;
    case 'search':
      return <SearchScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'tags':
      return <TagsScreen />;
    case 'trash':
      return <TrashScreen />;
    case 'mood-history':
      return <MoodHistoryScreen />;
    case 'sync-issues':
      return <SyncIssuesScreen />;
    case 'export':
      return <ExportScreen />;
    case 'delete-account':
      return <DeleteAccountScreen />;
    case 'lock':
      return <LockSettingsScreen />;
    case 'entry':
      // The editor is its own view at every width, never beside the list.
      return <EntryScreen key={route.id ?? 'new'} id={route.id} />;
    case 'not-found':
      return (
        <Screen>
          <EmptyState message={t('web.notFound')} />
        </Screen>
      );
  }
}
