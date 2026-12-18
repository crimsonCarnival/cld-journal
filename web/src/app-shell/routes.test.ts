import { describe, expect, it } from 'vitest';

import { parseRoute, paths } from './routes';

const ID = '00000000-0000-4000-8000-0000000000e1';

describe('parseRoute', () => {
  it('maps the tab paths to screens', () => {
    expect(parseRoute('/')).toEqual({ screen: 'home' });
    expect(parseRoute('/journal')).toEqual({ screen: 'journal' });
    expect(parseRoute('/settings')).toEqual({ screen: 'settings' });
    expect(parseRoute('/calendar')).toEqual({ screen: 'calendar' });
    expect(parseRoute('/search')).toEqual({ screen: 'search' });
  });

  it('maps the pages under settings', () => {
    expect(parseRoute(paths.tags)).toEqual({ screen: 'tags' });
    expect(parseRoute(paths.trash)).toEqual({ screen: 'trash' });
    expect(parseRoute(paths.moodHistory)).toEqual({ screen: 'mood-history' });
    expect(parseRoute(paths.syncIssues)).toEqual({ screen: 'sync-issues' });
    expect(parseRoute(paths.exportJournal)).toEqual({ screen: 'export' });
    expect(parseRoute(paths.deleteAccount)).toEqual({ screen: 'delete-account' });
    expect(parseRoute(paths.lock)).toEqual({ screen: 'lock' });
    expect(parseRoute('/settings/nope')).toEqual({ screen: 'not-found' });
    expect(parseRoute('/tags')).toEqual({ screen: 'not-found' });
  });

  it('maps entry paths, new or by id', () => {
    expect(parseRoute('/entry/new')).toEqual({ screen: 'entry', id: null });
    expect(parseRoute(`/entry/${ID}`)).toEqual({ screen: 'entry', id: ID });
  });

  it('ignores a trailing slash', () => {
    expect(parseRoute('/journal/')).toEqual({ screen: 'journal' });
  });

  it('rejects anything else, including malformed entry ids', () => {
    expect(parseRoute('/nope')).toEqual({ screen: 'not-found' });
    expect(parseRoute('/entry/not-a-uuid')).toEqual({ screen: 'not-found' });
    expect(parseRoute(`/entry/${ID}/extra`)).toEqual({ screen: 'not-found' });
  });
});

describe('paths', () => {
  it('builds the paths parseRoute reads', () => {
    expect(parseRoute(paths.entry(ID))).toEqual({ screen: 'entry', id: ID });
    expect(parseRoute(paths.newEntry)).toEqual({ screen: 'entry', id: null });
  });
});
