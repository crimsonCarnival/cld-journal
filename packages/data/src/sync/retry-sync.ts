import { nextFileAttemptAt } from '../storage/attachments';
import { nextAttemptAt } from '../storage/outbox';
import type { SqlDb } from '../storage/sql';

type Deps = {
  /**
   * When the earliest backed-off item may be tried again: outbox
   * nextAttemptAt and file transfers (nextFileAttemptAt); nextRetryAt gives both.
   */
  nextAttemptAt: () => Promise<number | null>;
  /** navigator.onLine on web; Expo's network state is async. */
  isOnline: () => boolean | Promise<boolean>;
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
    if (stopped || !(await isOnline())) return;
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

/**
 * When the earliest backed-off item, a queued change or a file transfer,
 * may be tried again, or null when nothing is waiting. For withRetry.
 */
export async function nextRetryAt(db: SqlDb): Promise<number | null> {
  const times = [await nextAttemptAt(db), await nextFileAttemptAt(db)].filter(
    (t): t is number => t !== null,
  );
  return times.length ? Math.min(...times) : null;
}
