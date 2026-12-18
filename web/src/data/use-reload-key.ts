import { useSyncStatus } from '@journal/data';
import { useEffect, useState } from 'react';

/**
 * Changes whenever lists should re-read the local database: after a sync
 * (other devices' changes arrived) and when the window regains focus.
 * Screens also re-read on mount, which covers returning from the editor.
 */
export function useReloadKey(): string {
  const lastSyncedAt = useSyncStatus((s) => s.lastSyncedAt);
  const [focusCount, setFocusCount] = useState(0);

  useEffect(() => {
    const onFocus = () => setFocusCount((n) => n + 1);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  return `${lastSyncedAt ?? ''}:${focusCount}`;
}
