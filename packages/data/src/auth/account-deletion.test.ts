import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { deleteAccountOnServer } from './account-deletion';

type Entry = { name: string; id: string | null };

/**
 * A stand-in for the few Supabase calls account deletion makes. Storage is a
 * set of paths under `<userId>/<attachmentId>/<file>`.
 */
function fakeSupabase(options: {
  authError?: { code?: string; name?: string; status?: number };
  stored?: string[];
  removeDeletesNothing?: boolean;
  rpcError?: { message: string };
}) {
  const stored = new Set(options.stored ?? []);
  const calls: string[] = [];
  const list = (prefix: string): Entry[] => {
    const names = new Map<string, Entry>();
    for (const path of stored) {
      if (!path.startsWith(`${prefix}/`)) continue;
      const rest = path.slice(prefix.length + 1);
      const [head, ...tail] = rest.split('/');
      names.set(head!, { name: head!, id: tail.length === 0 ? `id-${head}` : null });
    }
    return [...names.values()];
  };
  const client = {
    auth: {
      signInWithPassword: async () => {
        calls.push('signIn');
        return { error: options.authError ?? null };
      },
    },
    storage: {
      from: (bucket: string) => {
        expect(bucket).toBe('attachments');
        return {
          list: async (prefix: string) => ({ data: list(prefix), error: null }),
          remove: async (paths: string[]) => {
            calls.push(`remove:${paths.length}`);
            if (options.removeDeletesNothing) return { data: [], error: null };
            for (const path of paths) stored.delete(path);
            return { data: paths.map((name) => ({ name })), error: null };
          },
        };
      },
    },
    rpc: async (name: string) => {
      calls.push(`rpc:${name}`);
      return { error: options.rpcError ?? null };
    },
  };
  return { client: client as unknown as SupabaseClient, calls, stored };
}

const user = { id: 'u1', email: 'a@example.test' };

describe('deleteAccountOnServer', () => {
  it('stops at a wrong password without touching storage or the account', async () => {
    const { client, calls } = fakeSupabase({
      authError: { code: 'invalid_credentials', status: 400 },
      stored: ['u1/a/photo.jpg'],
    });
    expect(await deleteAccountOnServer(client, user, 'nope')).toBe('wrongPassword');
    expect(calls).toEqual(['signIn']);
  });

  it('reports offline when the password check cannot reach the server', async () => {
    const { client } = fakeSupabase({
      authError: { name: 'AuthRetryableFetchError', status: 0 },
    });
    expect(await deleteAccountOnServer(client, user, 'pw')).toBe('offline');
  });

  it('removes every stored file, then deletes the account', async () => {
    const { client, calls, stored } = fakeSupabase({
      stored: ['u1/a/photo.jpg', 'u1/b/notes.pdf', 'u1/loose.png', 'u2/c/other.jpg'],
    });
    expect(await deleteAccountOnServer(client, user, 'pw')).toBe('deleted');
    expect([...stored]).toEqual(['u2/c/other.jpg']);
    expect(calls.at(-1)).toBe('rpc:delete_account');
  });

  it('never deletes the account while files it cannot remove are left', async () => {
    const { client, calls } = fakeSupabase({
      stored: ['u1/a/photo.jpg'],
      removeDeletesNothing: true,
    });
    expect(await deleteAccountOnServer(client, user, 'pw')).toBe('failed');
    expect(calls).not.toContain('rpc:delete_account');
  });

  it('fails when the server refuses to delete the account', async () => {
    const { client } = fakeSupabase({ rpcError: { message: 'refused' } });
    expect(await deleteAccountOnServer(client, user, 'pw')).toBe('failed');
  });
});
