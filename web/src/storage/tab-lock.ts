export type LockManagerLike = Pick<LockManager, 'request'>;

export type TabLock = {
  /** Gives the lock up (sign-out, page leaving). */
  release: () => void;
  /** Resolves if another tab takes the lock over ("Use this tab"). */
  lost: Promise<void>;
};

/**
 * The account's database file can be open in one tab only (the OPFS pool
 * holds exclusive handles). `steal: false` returns null when another tab
 * holds it; `steal: true` takes it, and that tab's `lost` resolves so it can
 * close its database and step aside.
 */
export function acquireTabLock(
  locks: LockManagerLike,
  userId: string,
  steal: boolean,
): Promise<TabLock | null> {
  return new Promise((resolve) => {
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    let markLost!: () => void;
    const lost = new Promise<void>((done) => (markLost = done));

    const options: LockOptions = steal ? { steal: true } : { ifAvailable: true };
    locks
      .request(`journal-db-${userId}`, options, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        resolve({ release, lost });
        return held; // kept until release()
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') markLost();
      });
  });
}
