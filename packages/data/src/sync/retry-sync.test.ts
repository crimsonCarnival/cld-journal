import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enqueue } from '../storage/outbox';
import { migrate } from '../storage/schema';
import { openTestDb } from '../storage/test-db';

import { nextRetryAt, withRetry } from './retry-sync';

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

  it('asks an async network check (Expo) before scheduling', async () => {
    const sync = vi.fn(() => Promise.resolve());
    const retrying = withRetry(sync, {
      nextAttemptAt: () => Promise.resolve(12_000),
      isOnline: () => Promise.resolve(false),
    });
    await retrying.syncNow();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('stops retrying once stopped', async () => {
    const { sync, retrying } = setup({ due: [12_000] });
    await retrying.syncNow();
    retrying.stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });
});

describe('nextRetryAt', () => {
  it('is the earliest of the outbox head and file transfers, or null', async () => {
    vi.useRealTimers();
    const db = openTestDb();
    await migrate(db);
    expect(await nextRetryAt(db)).toBeNull();

    await enqueue(db, 'journal_entries', '["e1"]', { kind: 'insert', payload: {} });
    await db.run('UPDATE outbox SET next_attempt_at = 9000');
    expect(await nextRetryAt(db)).toBe(9000);

    await db.run('INSERT INTO storage_deletions (storage_path, next_attempt_at) VALUES (?, ?)', [
      'u/f/old.jpg',
      5000,
    ]);
    expect(await nextRetryAt(db)).toBe(5000);
  });
});
