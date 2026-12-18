type Deps = {
  /** When the queue's next change may be pushed again (outbox nextAttemptAt). */
  nextAttemptAt: () => Promise<number | null>;
  isOnline: () => boolean;
};

const MIN_DELAY_MS = 1_000;

/**
 * Wraps a sync so that a change waiting out a push backoff is retried when
 * it comes due. Without it the change would wait for an unrelated trigger
 * (focus, network change, another edit) while the app reads "Up to date".
 * Offline, nothing is scheduled: the online event syncs instead.
 */
export function withRetry(
  sync: () => Promise<void>,
  { nextAttemptAt, isOnline }: Deps,
): { syncNow: () => Promise<void>; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const syncNow = async () => {
    clearTimeout(timer);
    await sync();
    if (stopped || !isOnline()) return;
    const at = await nextAttemptAt().catch(() => null);
    if (at === null || stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), Math.max(at - Date.now(), MIN_DELAY_MS));
  };

  return {
    syncNow,
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
