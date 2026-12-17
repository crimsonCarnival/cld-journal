/**
 * Whether this browser can keep the journal on disk. The synchronous handles
 * themselves only exist inside workers, so a browser that passes this check
 * but still cannot open the pool gets 'opfs-unavailable' from the worker.
 */
export function hasOpfs(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function'
  );
}
