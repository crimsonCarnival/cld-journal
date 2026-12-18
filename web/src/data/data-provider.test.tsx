// @vitest-environment jsdom
import type * as JournalData from '@journal/data';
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
  deleteAccountFiles: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve({ error: null })),
  loseLock: () => undefined as void,
  reopenUserDb: vi.fn(() => Promise.resolve()),
  releaseDbWorker: vi.fn(() => undefined),
  deleteOnServer: vi.fn(() => Promise.resolve('deleted')),
  retryDeps: null as { nextAttemptAt: () => Promise<number | null> } | null,
}));

vi.mock('@journal/data', async (original) => {
  const actual = await original<typeof JournalData>();
  return {
    ...actual,
    deleteAccountOnServer: mocks.deleteOnServer,
    // Records what the provider schedules retries from.
    withRetry: (...args: Parameters<typeof actual.withRetry>) => {
      mocks.retryDeps = args[1];
      return actual.withRetry(...args);
    },
  };
});

vi.mock('@/auth/auth-provider', () => ({
  useAuth: () => ({ ready: true, session: mocks.session }),
}));
vi.mock('@/storage/attachment-files', () => ({
  deleteAccountFiles: mocks.deleteAccountFiles,
  sweepLocalFiles: () => Promise.resolve(),
}));
vi.mock('@/storage/opfs-support', () => ({ hasOpfs: () => true }));
vi.mock('@/storage/tab-lock', () => ({
  acquireTabLock: () =>
    Promise.resolve({
      release: () => undefined,
      lost: new Promise<void>((resolve) => {
        mocks.loseLock = resolve;
      }),
    }),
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
  reopenUserDb: mocks.reopenUserDb,
  releaseDbWorker: mocks.releaseDbWorker,
}));

const { DataProvider, deleteAccountAndWipe, signOutAndWipe, useData } =
  await import('./data-provider');
const { trackSave } = await import('./pending-saves');
const { isLockOn, setPasscode } = await import('@/lock/lock-store');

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
  mocks.deleteAccountFiles.mockClear();
  mocks.signOut.mockClear();
  mocks.reopenUserDb.mockClear();
  mocks.releaseDbWorker.mockClear();
  mocks.deleteOnServer.mockReset();
  mocks.deleteOnServer.mockResolvedValue('deleted');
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
    expect(mocks.deleteAccountFiles).toHaveBeenCalledWith(A);
  });

  it('signOutAndWipe deletes the attachment files before ending the session', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    await act(() => signOutAndWipe(latest()!));
    expect(mocks.deleteAccountFiles.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.signOut.mock.invocationCallOrder[0]!,
    );
  });

  it('signOutAndWipe keeps the session when the files cannot be deleted', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    mocks.deleteAccountFiles.mockRejectedValueOnce(new Error('NoModificationAllowedError'));
    await expect(signOutAndWipe(latest()!)).rejects.toThrow();
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.reopenUserDb).toHaveBeenCalledWith(A, expect.anything());
  });

  it('signOutAndWipe drops the pages kept for offline reloads, not the build files', async () => {
    const deleted: string[] = [];
    vi.stubGlobal('caches', {
      keys: async () => ['journal-pages-v1', 'journal-static-v1', 'other'],
      delete: async (name: string) => deleted.push(name) > 0,
    });
    try {
      session(A);
      render(tree());
      await waitFor(() => expect(latest()?.userId).toBe(A));
      await act(() => signOutAndWipe(latest()!));
      expect(deleted).toEqual(['journal-pages-v1']);
    } finally {
      vi.unstubAllGlobals();
    }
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

  it('signOutAndWipe reopens the database when the delete fails', async () => {
    // Otherwise the page keeps a closed database: every save and sync fails.
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    const data = latest()!;
    mocks.deleteUserDb.mockRejectedValueOnce(new Error('SQLite error: unknown'));
    await expect(signOutAndWipe(data)).rejects.toThrow();
    expect(mocks.reopenUserDb).toHaveBeenCalledWith(A, data.db);
  });

  it('deleteAccountAndWipe wipes this browser before ending the session, once the server deleted the account', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    const outcome = await act(() => deleteAccountAndWipe(latest()!, 'a@example.test', 'pw'));
    expect(outcome).toBe('deleted');
    expect(mocks.deleteOnServer).toHaveBeenCalledWith(
      expect.anything(),
      { id: A, email: 'a@example.test' },
      'pw',
    );
    expect(mocks.closed).toContain(A);
    expect(mocks.deleteUserDb).toHaveBeenCalledWith(A);
    expect(mocks.deleteAccountFiles).toHaveBeenCalledWith(A);
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.deleteAccountFiles.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.signOut.mock.invocationCallOrder[0]!,
    );
  });

  it('deleteAccountAndWipe touches nothing in this browser when the server did not delete', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    mocks.deleteOnServer.mockResolvedValueOnce('wrongPassword');
    expect(await deleteAccountAndWipe(latest()!, 'a@example.test', 'nope')).toBe('wrongPassword');
    expect(mocks.closed).toEqual([]);
    expect(mocks.deleteUserDb).not.toHaveBeenCalled();
    expect(mocks.deleteAccountFiles).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('deleteAccountAndWipe still ends the session when a local delete fails', async () => {
    // The account is gone: a leftover file must not keep the user signed in.
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    mocks.deleteUserDb.mockRejectedValueOnce(new Error('SQLite error: unknown'));
    mocks.deleteAccountFiles.mockRejectedValueOnce(new Error('NoModificationAllowedError'));
    expect(await deleteAccountAndWipe(latest()!, 'a@example.test', 'pw')).toBe('deleted');
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('retries when a backed-off file transfer comes due, not only queued changes', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    await mocks.raw
      .get(A)!
      .run('INSERT INTO storage_deletions (storage_path, next_attempt_at) VALUES (?, ?)', [
        `${A}/f/old.jpg`,
        5000,
      ]);
    expect(await mocks.retryDeps!.nextAttemptAt()).toBe(5000);
  });

  it('deleteAccountAndWipe forgets the journal lock of the deleted account', async () => {
    session(A);
    render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    await setPasscode(localStorage, A, '2468');
    await setPasscode(localStorage, B, '2468');
    await act(() => deleteAccountAndWipe(latest()!, 'a@example.test', 'pw'));
    expect(isLockOn(localStorage, A)).toBe(false);
    expect(isLockOn(localStorage, B)).toBe(true);
  });

  it('on takeover, lets pending saves finish, then closes and frees the files', async () => {
    session(A);
    const view = render(tree());
    await waitFor(() => expect(latest()?.userId).toBe(A));
    let finishSave = () => undefined as void;
    trackSave(new Promise<void>((resolve) => (finishSave = resolve)));

    act(() => mocks.loseLock());
    // The screens give way to "open in another tab" at once...
    await waitFor(() => expect(view.queryByRole('button')).not.toBeNull());
    // ...but the database stays open until the save has been written.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.closed).toEqual([]);
    expect(mocks.releaseDbWorker).not.toHaveBeenCalled();

    finishSave();
    await waitFor(() => expect(mocks.releaseDbWorker).toHaveBeenCalled());
    expect(mocks.closed).toEqual([A]);
  });
});
