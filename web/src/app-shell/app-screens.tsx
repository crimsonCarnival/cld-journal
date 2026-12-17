'use client';

import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { EmptyState, Screen } from '@/components/screen';
import { HomeScreen } from '@/screens/home-screen';
import { JournalScreen } from '@/screens/journal-screen';

import { parseRoute } from './routes';

/** Picks the screen for the current path. Settings and the editor arrive in Tasks 11–12. */
export function AppScreens() {
  const { t } = useTranslation();
  const route = parseRoute(usePathname());
  switch (route.screen) {
    case 'home':
      return <HomeScreen />;
    case 'journal':
      return <JournalScreen />;
    case 'settings':
      return <Screen title={t('tabs.settings')} />;
    case 'entry':
      return <Screen />;
    case 'not-found':
      return (
        <Screen>
          <EmptyState message={t('web.notFound')} />
        </Screen>
      );
  }
}
