import type { Database } from '@journal/core';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { routeFor } from './auth/route-guard';
import { publicEnv } from './env';
import { buildCsp } from './security/csp';

const SECURITY_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

/**
 * Runs before every page: sets the CSP with a fresh nonce, refreshes the
 * Supabase session cookie, and keeps signed-out visitors on the guest
 * screens. It never reads journal data; that lives only in the browser.
 */
export async function proxy(request: NextRequest) {
  const { supabaseUrl, supabasePublishableKey } = publicEnv();
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, supabaseUrl, { dev: process.env.NODE_ENV === 'development' });

  // Next reads the nonce from the request's CSP header and applies it to its
  // own scripts; the root layout reads x-nonce for the tokens <style>.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const forward = () => NextResponse.next({ request: { headers: requestHeaders } });

  let response = forward();
  const supabase = createServerClient<Database>(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        // Refreshed tokens: visible to this request's render and sent back.
        for (const { name, value } of toSet) request.cookies.set(name, value);
        requestHeaders.set('cookie', request.cookies.toString());
        response = forward();
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });
  // Validates the JWT (and refreshes it if needed). Do not use getSession()
  // here: it trusts the cookie without checking it.
  const { data } = await supabase.auth.getClaims();

  const target = routeFor(request.nextUrl.pathname, Boolean(data?.claims));
  if (target) {
    const redirect = NextResponse.redirect(new URL(target, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    response = redirect;
  }

  response.headers.set('Content-Security-Policy', csp);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(key, value);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|sw.js).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
