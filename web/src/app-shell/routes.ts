/** The signed-in app's screens. */
export type Route =
  | { screen: 'home' }
  | { screen: 'journal' }
  | { screen: 'calendar' }
  | { screen: 'search' }
  | { screen: 'settings' }
  | { screen: 'tags' }
  | { screen: 'trash' }
  | { screen: 'mood-history' }
  | { screen: 'sync-issues' }
  | { screen: 'export' }
  | { screen: 'delete-account' }
  | { screen: 'lock' }
  | { screen: 'entry'; id: string | null }
  | { screen: 'not-found' };

type TabScreen = 'journal' | 'calendar' | 'search' | 'settings';
type SettingsPage =
  'tags' | 'trash' | 'mood-history' | 'sync-issues' | 'export' | 'delete-account' | 'lock';
const TABS = new Set<string>(['journal', 'calendar', 'search', 'settings']);
const SETTINGS_PAGES = new Set<string>([
  'tags',
  'trash',
  'mood-history',
  'sync-issues',
  'export',
  'delete-account',
  'lock',
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const paths = {
  home: '/',
  journal: '/journal',
  calendar: '/calendar',
  search: '/search',
  settings: '/settings',
  tags: '/settings/tags',
  trash: '/settings/trash',
  moodHistory: '/settings/mood-history',
  syncIssues: '/settings/sync-issues',
  exportJournal: '/settings/export',
  deleteAccount: '/settings/delete-account',
  lock: '/settings/lock',
  newEntry: '/entry/new',
  /** A new entry about another day (from the calendar). */
  newEntryOn: (date: string) => `/entry/new?date=${date}`,
  entry: (id: string) => `/entry/${id}`,
} as const;

export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean);
  const [first, second, ...rest] = parts;
  if (parts.length === 0) return { screen: 'home' };
  if (parts.length === 1 && first && TABS.has(first)) return { screen: first as TabScreen };
  if (first === 'settings' && parts.length === 2 && second && SETTINGS_PAGES.has(second)) {
    return { screen: second as SettingsPage };
  }
  if (first === 'entry' && second !== undefined && rest.length === 0) {
    if (second === 'new') return { screen: 'entry', id: null };
    if (UUID.test(second)) return { screen: 'entry', id: second };
  }
  return { screen: 'not-found' };
}
