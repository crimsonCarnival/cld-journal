import { afterEach, describe, expect, it, vi } from 'vitest';

import { secondsUntilResend, startEmailCooldown } from './email-cooldown';

afterEach(() => {
  vi.useRealTimers();
});

describe('email cooldown', () => {
  it('waits 60 seconds per address and flow, ignoring case and spaces', () => {
    vi.useFakeTimers();
    const email = 'cooldown@example.com';
    startEmailCooldown('reset', ` ${email} `);
    vi.advanceTimersByTime(59_500);
    expect(secondsUntilResend('reset', email.toUpperCase())).toBe(1);
    expect(secondsUntilResend('signUp', email)).toBe(0);
    expect(secondsUntilResend('reset', 'other@example.com')).toBe(0);
    vi.advanceTimersByTime(500);
    expect(secondsUntilResend('reset', email)).toBe(0);
  });
});
