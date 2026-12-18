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
      // Wide windows keep the list beside the editor; narrow ones give the
      // editor the whole screen.
      return (
        <div className="flex flex-1 lg:grid lg:h-dvh lg:grid-cols-[minmax(320px,420px)_1fr]">
          <div className="hidden lg:block lg:overflow-y-auto">
            <JournalScreen />
          </div>
          <div className="flex flex-1 flex-col lg:overflow-y-auto">
            <EntryScreen key={route.id ?? 'new'} id={route.id} />
          </div>
        </div>
      );
    case 'not-found':
      return (
        <Screen>
          <EmptyState message={t('web.notFound')} />
        </Screen>
      );
  }
}
