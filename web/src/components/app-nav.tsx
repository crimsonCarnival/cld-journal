'use client';

import { BookOpen, CalendarDays, House, Search, Settings, type LucideIcon } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { parseRoute, paths, type Route } from '@/app-shell/routes';

import { glassPanel } from './glass';

type Item = {
  href: string;
  label: 'tabs.home' | 'tabs.journal' | 'tabs.calendar' | 'tabs.search' | 'tabs.settings';
  icon: LucideIcon;
  screens: Route['screen'][];
};

// Same items, labels and icons as mobile's tabs.
const ITEMS: Item[] = [
  { href: paths.home, label: 'tabs.home', icon: House, screens: ['home'] },
  { href: paths.journal, label: 'tabs.journal', icon: BookOpen, screens: ['journal', 'entry'] },
  { href: paths.calendar, label: 'tabs.calendar', icon: CalendarDays, screens: ['calendar'] },
  { href: paths.search, label: 'tabs.search', icon: Search, screens: ['search'] },
  {
    href: paths.settings,
    label: 'tabs.settings',
    icon: Settings,
    screens: ['settings', 'tags', 'trash', 'mood-history', 'sync-issues'],
  },
];

function NavItems({ layout }: { layout: 'sidebar' | 'tabs' }) {
  const { t } = useTranslation();
  const screen = parseRoute(usePathname()).screen;
  return ITEMS.map(({ href, label, icon: Icon, screens }) => {
    const active = screens.includes(screen);
    return (
      <AppLink
        key={href}
        href={href}
        aria-current={active ? 'page' : undefined}
        className={[
          'flex items-center rounded-[20px] font-label transition-colors hover:bg-secondary',
          active ? 'text-accent' : 'text-muted',
          layout === 'sidebar'
            ? 'min-h-12 gap-3 px-4 text-lg'
            : 'min-h-12 flex-1 flex-col justify-center gap-0.5 text-xs',
        ].join(' ')}
      >
        <Icon
          size={24}
          strokeWidth={active ? 2.5 : 1.5}
          className={active ? 'fill-glow-violet' : 'fill-transparent'}
          aria-hidden
        />
        {t(label)}
      </AppLink>
    );
  });
}

/**
 * Wide screens: a sidebar. Narrow screens: mobile's floating tab bar, hidden
 * while an entry is open so the editor gets the whole screen.
 */
export function AppNav() {
  const { t } = useTranslation();
  const editing = parseRoute(usePathname()).screen === 'entry';
  return (
    <>
      <nav
        aria-label={t('common.appName')}
        className={`${glassPanel} fixed inset-y-3 left-3 z-20 hidden w-56 flex-col gap-1 rounded-[28px] p-3 lg:flex`}
      >
        <p className="px-4 pb-4 pt-3 font-title text-3xl text-text">{t('common.appName')}</p>
        <NavItems layout="sidebar" />
      </nav>
      {editing ? null : (
        <nav
          aria-label={t('common.appName')}
          className={`${glassPanel} fixed inset-x-3 bottom-3 z-20 flex h-[70px] gap-1 rounded-[28px] px-1 py-2 lg:hidden`}
        >
          <NavItems layout="tabs" />
        </nav>
      )}
    </>
  );
}
