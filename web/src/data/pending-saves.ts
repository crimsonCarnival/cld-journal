let last: Promise<unknown> = Promise.resolve();

/**
 * Registers a save started by an editor that is closing. Opening an entry
 * and handing the database to another tab both wait for these, so the last
 * keystrokes are never read stale or cut off by a close.
 */
export function trackSave(save: Promise<unknown>): void {
  last = Promise.allSettled([last, save]);
}

/** Settles once every tracked save has finished (successfully or not). */
export const afterPendingSaves = (): Promise<unknown> => last;
