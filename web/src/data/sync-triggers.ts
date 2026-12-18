type EventTargets = {
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>;
};

/**
 * Web equivalents of mobile's sync triggers: the tab coming back to the
 * foreground (AppState 'active') and the network returning (expo-network).
 * Returns a function that removes both listeners.
 */
export function bindSyncTriggers({ doc, win }: EventTargets, syncNow: () => void): () => void {
  const onVisible = () => {
    if (doc.visibilityState === 'visible') syncNow();
  };
  const onOnline = () => syncNow();
  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('online', onOnline);
  return () => {
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('online', onOnline);
  };
}
