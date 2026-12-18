'use client';

import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { EmptyState, Screen } from '@/components/screen';
import { EntryScreen } from '@/screens/entry-screen';
import { HomeScreen } from '@/screens/home-screen';
import { JournalScreen } from '@/screens/journal-screen';
import { SettingsScreen } from '@/screens/settings-screen';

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
    case 'settings':
      return <SettingsScreen />;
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
