'use client';

import { useEffect } from 'react';

/**
 * Registers public/sw.js, which lets the app reload offline. Production
 * builds only: in development it would serve stale pages over hot reload.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    // Not fatal: the app works online without it.
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return null;
}

/**
 * Drops the pages sw.js keeps for offline reloads (explicit sign-out and
 * account deletion), so this browser keeps nothing of the account. Build
 * files stay: they hold no account data.
 */
export async function forgetCachedPages(): Promise<void> {
  if (typeof caches === 'undefined') return;
  for (const name of await caches.keys()) {
    if (name.startsWith('journal-pages')) await caches.delete(name);
  }
}
