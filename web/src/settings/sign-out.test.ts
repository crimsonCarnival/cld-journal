import { createI18n } from '@journal/i18n';
import { describe, expect, it, vi } from 'vitest';

import { confirmSignOut } from './sign-out';

const i18n = createI18n('en');
await i18n.init({ initAsync: false });

describe('confirmSignOut', () => {
  it('asks first when changes have not synced, and keeps them if declined', async () => {
    const confirm = vi.fn(() => Promise.resolve(false));
    const signOut = vi.fn(() => Promise.resolve());

    const done = await confirmSignOut({
      unsynced: () => Promise.resolve(3),
      confirm,
      t: i18n.t,
      signOut,
    });

    expect(done).toBe(false);
    expect(signOut).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('3'));
  });

  it('signs out when the user confirms losing unsynced changes', async () => {
    const signOut = vi.fn(() => Promise.resolve());
    const done = await confirmSignOut({
      unsynced: () => Promise.resolve(1),
      confirm: () => Promise.resolve(true),
      t: i18n.t,
      signOut,
    });
    expect(done).toBe(true);
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('signs out without asking when everything has synced', async () => {
    const confirm = vi.fn(() => Promise.resolve(false));
    const signOut = vi.fn(() => Promise.resolve());

    const done = await confirmSignOut({
      unsynced: () => Promise.resolve(0),
      confirm,
      t: i18n.t,
      signOut,
    });

    expect(done).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledOnce();
  });
});
