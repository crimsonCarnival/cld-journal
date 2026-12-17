import { describe, expect, it } from 'vitest';

import { routeFor } from './route-guard';

describe('routeFor', () => {
  it('sends signed-out visitors of the app to sign-in', () => {
    expect(routeFor('/journal', false)).toBe('/sign-in');
    expect(routeFor('/', false)).toBe('/sign-in');
  });

  it('sends signed-in visitors of guest screens home', () => {
    expect(routeFor('/sign-in', true)).toBe('/');
    expect(routeFor('/sign-up', true)).toBe('/');
  });

  it('lets guest screens through when signed out', () => {
    expect(routeFor('/forgot-password', false)).toBeNull();
    expect(routeFor('/check-email', false)).toBeNull();
  });

  it('never redirects the callback or password reset', () => {
    expect(routeFor('/auth/callback', true)).toBeNull();
    expect(routeFor('/auth/callback', false)).toBeNull();
    expect(routeFor('/reset-password', true)).toBeNull();
  });

  it('lets app screens through when signed in', () => {
    expect(routeFor('/journal', true)).toBeNull();
  });
});
