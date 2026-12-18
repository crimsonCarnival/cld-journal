/**
 * How long the app may stay in the background before it locks again. Short
 * enough that a phone left on a table is covered, long enough that checking
 * a message or picking a file does not ask again.
 */
export const LOCK_AFTER_MS = 30_000;

/** Whether returning to the app should require unlocking. */
export function shouldLockOnResume(
  enabled: boolean,
  backgroundedAt: number | null,
  now: number,
): boolean {
  if (!enabled || backgroundedAt === null) return false;
  return now - backgroundedAt >= LOCK_AFTER_MS;
}
