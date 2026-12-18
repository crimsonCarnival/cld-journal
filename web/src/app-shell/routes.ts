/** The signed-in app's screens. Calendar, search and the rest arrive in W2. */
export type Route =
  | { screen: 'home' }
  | { screen: 'journal' }
  | { screen: 'settings' }
  | { screen: 'entry'; id: string | null }
  | { screen: 'not-found' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const paths = {
  home: '/',
  journal: '/journal',
  settings: '/settings',
  newEntry: '/entry/new',
  entry: (id: string) => `/entry/${id}`,
} as const;

export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean);
  const [first, second, ...rest] = parts;
  if (parts.length === 0) return { screen: 'home' };
  if (parts.length === 1 && first === 'journal') return { screen: 'journal' };
  if (parts.length === 1 && first === 'settings') return { screen: 'settings' };
  if (first === 'entry' && second !== undefined && rest.length === 0) {
    if (second === 'new') return { screen: 'entry', id: null };
    if (UUID.test(second)) return { screen: 'entry', id: second };
  }
  return { screen: 'not-found' };
}
