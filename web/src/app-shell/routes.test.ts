import { describe, expect, it } from 'vitest';

import { parseRoute, paths } from './routes';

const ID = '00000000-0000-4000-8000-0000000000e1';

describe('parseRoute', () => {
  it('maps the tab paths to screens', () => {
    expect(parseRoute('/')).toEqual({ screen: 'home' });
    expect(parseRoute('/journal')).toEqual({ screen: 'journal' });
    expect(parseRoute('/settings')).toEqual({ screen: 'settings' });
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
