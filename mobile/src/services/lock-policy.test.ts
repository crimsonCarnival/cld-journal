import { describe, expect, it } from 'vitest';

import { LOCK_AFTER_MS, shouldLockOnResume } from './lock-policy';

describe('shouldLockOnResume', () => {
  it('locks after the grace period in the background', () => {
    expect(shouldLockOnResume(true, 0, LOCK_AFTER_MS)).toBe(true);
    expect(shouldLockOnResume(true, 0, LOCK_AFTER_MS - 1)).toBe(false);
  });
  it('never locks when the lock is off or the app never left', () => {
    expect(shouldLockOnResume(false, 0, 10 * LOCK_AFTER_MS)).toBe(false);
    expect(shouldLockOnResume(true, null, 10 * LOCK_AFTER_MS)).toBe(false);
  });
});
