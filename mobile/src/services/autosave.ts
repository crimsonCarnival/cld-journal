// Debounced autosave for one open entry (spec §11). Plain logic, no React, so
// timing and races are unit-tested with fake timers.
//
// Guarantees:
// - At most one save runs at a time; edits made during a save are merged and
//   saved after it, so a slow write can never overwrite a newer one.
// - A failed save keeps its changes and retries on the next edit or flush.
// - flush() (leaving the screen, app going to background) resolves once
//   everything typed so far is written, or the write has failed.

export type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'failed';

export type Autosave<P extends object> = {
  /** Record an edit. Later values win per field. */
  change: (patch: P) => void;
  /** Save pending edits now. Resolves true if everything is written. */
  flush: () => Promise<boolean>;
  /** Stop timers. Call flush() first if edits must not be lost. */
  dispose: () => void;
};

export function createAutosave<P extends object>(options: {
  save: (patch: P) => Promise<void>;
  onStatus: (status: AutosaveStatus) => void;
  delayMs?: number;
}): Autosave<P> {
  const { save, onStatus, delayMs = 800 } = options;
  let pending: P | null = null;
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Saves the current batch, or joins the save already running. */
  const run = (): Promise<boolean> => {
    if (running) return running;
    if (!pending) return Promise.resolve(true);
    const batch = pending;
    pending = null;
    onStatus('saving');
    running = save(batch)
      .then(
        () => {
          onStatus(pending ? 'dirty' : 'saved');
          return true;
        },
        () => {
          // Put the failed batch back underneath anything typed meanwhile.
          pending = pending ? { ...batch, ...pending } : batch;
          onStatus('failed');
          return false;
        },
      )
      .finally(() => {
        running = null;
      });
    return running;
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void run().then((ok) => {
        // Edits arrived during that save: give them their own debounce.
        if (ok && pending) schedule();
      });
    }, delayMs);
  };

  return {
    change(patch) {
      pending = pending ? { ...pending, ...patch } : patch;
      onStatus('dirty');
      schedule();
    },
    async flush() {
      clearTimeout(timer);
      // A save in progress may finish with newer edits queued behind it.
      while (running || pending) {
        if (!(await run())) return false;
      }
      return true;
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}
