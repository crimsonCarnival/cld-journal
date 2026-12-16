import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAutosave, type AutosaveStatus } from './autosave';

type Patch = { title?: string; body?: string };

function setup(saveImpl?: (patch: Patch) => Promise<void>) {
  const saves: Patch[] = [];
  const statuses: AutosaveStatus[] = [];
  const save = vi.fn(async (patch: Patch) => {
    saves.push(patch);
    await saveImpl?.(patch);
  });
  const autosave = createAutosave<Patch>({ save, onStatus: (s) => statuses.push(s), delayMs: 500 });
  return { autosave, save, saves, statuses };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createAutosave', () => {
  it('debounces rapid typing into one save with the latest values', async () => {
    const { autosave, saves, statuses } = setup();
    autosave.change({ body: 'h' });
    autosave.change({ body: 'he' });
    autosave.change({ title: 'T', body: 'hey' });

    await vi.advanceTimersByTimeAsync(499);
    expect(saves).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);

    expect(saves).toEqual([{ title: 'T', body: 'hey' }]);
    expect(statuses.at(-1)).toBe('saved');
  });

  it('never runs two saves at once; edits during a save follow it', async () => {
    let release!: () => void;
    const { autosave, saves } = setup((p) =>
      p.body === 'first' ? new Promise((r) => (release = r)) : Promise.resolve(),
    );
    autosave.change({ body: 'first' });
    await vi.advanceTimersByTimeAsync(500);
    autosave.change({ body: 'second' });
    await vi.advanceTimersByTimeAsync(500); // debounce fires while 'first' is still saving

    expect(saves).toEqual([{ body: 'first' }]);
    release();
    await vi.advanceTimersByTimeAsync(500);
    expect(saves).toEqual([{ body: 'first' }, { body: 'second' }]);
  });

  it('flush writes immediately and waits for a save in progress', async () => {
    let release!: () => void;
    const { autosave, saves } = setup((p) =>
      p.body === 'a' ? new Promise((r) => (release = r)) : Promise.resolve(),
    );
    autosave.change({ body: 'a' });
    await vi.advanceTimersByTimeAsync(500);
    autosave.change({ body: 'b' });

    const flushed = autosave.flush();
    release();
    expect(await flushed).toBe(true);
    expect(saves).toEqual([{ body: 'a' }, { body: 'b' }]);
  });

  it('keeps a failed batch and retries it merged with newer edits', async () => {
    let fail = true;
    const { autosave, saves, statuses } = setup(() =>
      fail ? Promise.reject(new Error('disk full')) : Promise.resolve(),
    );
    autosave.change({ title: 'T', body: 'a' });
    expect(await autosave.flush()).toBe(false);
    expect(statuses.at(-1)).toBe('failed');

    fail = false;
    autosave.change({ body: 'b' });
    expect(await autosave.flush()).toBe(true);
    expect(saves.at(-1)).toEqual({ title: 'T', body: 'b' });
  });

  it('does nothing when there is nothing to save', async () => {
    const { autosave, save } = setup();
    expect(await autosave.flush()).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });
});
