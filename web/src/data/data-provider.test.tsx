// @vitest-environment jsdom
import { enqueue, migrate, rowKey, unsyncedCount, type SqlDb } from '@journal/data';
import { openTestDb } from '@journal/data/test-db';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';

const mocks = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  raw: new Map<string, SqlDb>(),
  closed: [] as string[],
  deleteUserDb: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve({ error: null })),
}));

vi.mock('@/auth/auth-provider', () => ({
  useAuth: () => ({ ready: true, session: mocks.session }),
}));
vi.mock('@/storage/opfs-support', () => ({ hasOpfs: () => true }));
vi.mock('@/storage/tab-lock', () => ({
  acquireTabLock: () => Promise.resolve({ release: () => undefined, lost: new Promise(() => {}) }),
}));
vi.mock('@/supabase/browser-client', () => ({
  getSupabase: () => ({
    auth: { signOut: mocks.signOut },
    rpc: () => Promise.reject(new Error('offline')),
  }),
}));
vi.mock('@/storage/user-db', () => ({
  openUserDb: async (userId: string) => {
    const raw = openTestDb();
    await migrate(raw);
    mocks.raw.set(userId, raw);
    // close() is observed but leaves the raw db readable for assertions.
    return {
      ...raw,
      close: () => {
        mocks.closed.push(userId);
        return Promise.resolve();
      },
    } satisfies SqlDb;
  },
  deleteUserDb: mocks.deleteUserDb,
}));

const { DataProvider, signOutAndWipe, useData } = await import('./data-provider');

let seen: ReturnType<typeof useData>[] = [];
function Probe() {
  seen.push(useData());
  return null;
}
const latest = () => seen[seen.length - 1] ?? null;
const session = (id: string | null) => {
  mocks.session = id ? { user: { id } } : null;
};
const tree = () => (
  <DataProvider>
    <Probe />
  </DataProvider>
);

beforeEach(() => {
  seen = [];
  mocks.raw.clear();
  mocks.closed = [];
  mocks.deleteUserDb.mockClear();
  mocks.signOut.mockClear();
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
});
afterEach(cleanup);

describe('DataProvider', () => {
  it('closes the database when the session ends, but does not delete it', async () => {
    session(A);
    const view = render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    const raw = mocks.raw.get(A)!;
    await enqueue(raw, 'journal_entries', rowKey('journal_entries', { id: A }), {
      kind: 'insert',
      payload: { id: A },
    });

    session(null);
    view.rerender(tree());
    await waitFor(() => expect(mocks.closed).toEqual([A]));
    expect(latest()).toBeNull();
    expect(mocks.deleteUserDb).not.toHaveBeenCalled();
    expect(await unsyncedCount(raw)).toBe(1);
  });

  it('never exposes the previous account after switching', async () => {
    session(A);
    const view = render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));

    session(B);
    seen = [];
    view.rerender(tree());
    await waitFor(() => expect(latest()?.userId).toBe(B));
    expect(seen.some((data) => data?.userId === A)).toBe(false);
    expect(mocks.closed).toContain(A);
    expect(mocks.deleteUserDb).not.toHaveBeenCalled();
  });

  it('signOutAndWipe signs out this browser and deletes the account database', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    await act(() => signOutAndWipe(latest()!));
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.deleteUserDb).toHaveBeenCalledWith(A);
  });

  it('signOutAndWipe deletes the database before ending the session', async () => {
    // Ending the session reloads every tab into /sign-in, which would cut a
    // delete still in flight short and leave the journal on disk.
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    await act(() => signOutAndWipe(latest()!));
    expect(mocks.deleteUserDb.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.signOut.mock.invocationCallOrder[0]!,
    );
  });

  it('signOutAndWipe keeps the session when the delete fails', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    mocks.deleteUserDb.mockRejectedValueOnce(new Error('SQLite error: unknown'));
    await expect(signOutAndWipe(latest()!)).rejects.toThrow();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
});
