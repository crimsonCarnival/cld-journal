import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withRetry } from './retry-sync';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
});
afterEach(() => vi.useRealTimers());

const setup = (over: { online?: boolean; due?: (number | null)[] } = {}) => {
  const due = [...(over.due ?? [null])];
  const sync = vi.fn(() => Promise.resolve());
  const retrying = withRetry(sync, {
    nextAttemptAt: () => Promise.resolve(due.length > 1 ? due.shift()! : due[0]!),
    isOnline: () => over.online ?? true,
  });
  return { sync, retrying };
};

describe('withRetry', () => {
  it('syncs again when a backed-off change comes due', async () => {
    const { sync, retrying } = setup({ due: [12_000, null] });
    await retrying.syncNow();
    expect(sync).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_999);
    expect(sync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('schedules nothing when the queue is empty', async () => {
    const { sync, retrying } = setup({ due: [null] });
    await retrying.syncNow();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('leaves retries to the online event while offline', async () => {
    const { sync, retrying } = setup({ online: false, due: [12_000] });
    await retrying.syncNow();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('waits at least a second, even for a change already due', async () => {
    const { sync, retrying } = setup({ due: [5_000, null] });
    await retrying.syncNow();
    await vi.advanceTimersByTimeAsync(999);
    expect(sync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('stops retrying once stopped', async () => {
    const { sync, retrying } = setup({ due: [12_000] });
    await retrying.syncNow();
    retrying.stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });
});
