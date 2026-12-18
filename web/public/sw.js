// Lets the journal reload without a network once it has been opened online.
// The journal itself lives in OPFS; this only keeps the app's pages and
// build files. Server HTML holds no journal data or session (data loads in
// the browser), so caching it exposes nothing new.
//
// - Page loads: network first; offline, the cached copy of that URL, or
//   else any cached page of the app (every signed-in path renders the same
//   page and routes on the client).
// - /_next/static: content-hashed and immutable, so cache first.
// - Everything else (Supabase, fonts, RSC requests) goes to the network.
//
// Bump VERSION to drop every cache on the next visit.

const VERSION = 'v1';
const PAGES = `journal-pages-${VERSION}`;
const STATIC = `journal-static-${VERSION}`;
const MAX_STATIC = 300;
// The guest and email-link routes of src/auth/route-guard.ts.
const GUEST = new Set([
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/check-email',
  '/reset-password',
]);

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('journal-') && name !== PAGES && name !== STATIC) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

/** A response worth keeping: same origin, complete, not a redirect (e.g. to sign-in). */
const cacheable = (response) =>
  response.ok && response.type === 'basic' && !response.redirected && response.status === 200;

async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_STATIC))) await cache.delete(key);
}

async function page(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    if (cacheable(response)) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const exact = await cache.match(request, { ignoreSearch: true });
    if (exact) return exact;
    const [any] = await cache.keys();
    const fallback = any && (await cache.match(any));
    if (fallback) return fallback;
    throw error;
  }
}

async function staticFile(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (cacheable(response)) {
    await cache.put(request, response.clone());
    await trim(cache);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Email links carry one-time codes: never keep those pages.
  if (url.pathname.startsWith('/auth/')) return;

  if (request.mode === 'navigate') {
    // Guest screens need the network anyway (signing in), and must never
    // be the fallback for an app page.
    if (GUEST.has(url.pathname)) return;
    event.respondWith(page(request));
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(staticFile(request));
  }
});
