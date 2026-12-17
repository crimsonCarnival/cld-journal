'use client';

import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { EmptyState, Screen } from '@/components/screen';

import { parseRoute } from './routes';

/** Picks the screen for the current path. Screens arrive in Tasks 10–12. */
export function AppScreens() {
  const { t } = useTranslation();
  const route = parseRoute(usePathname());
  switch (route.screen) {
    case 'home':
      return <Screen title={t('tabs.home')} />;
    case 'journal':
      return <Screen title={t('tabs.journal')} />;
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
