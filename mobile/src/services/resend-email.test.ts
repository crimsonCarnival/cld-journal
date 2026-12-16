import { afterEach, describe, expect, it, vi } from 'vitest';

import { resendEmail, secondsUntilResend, startEmailCooldown } from './resend-email';

const { resend, reset } = vi.hoisted(() => ({ resend: vi.fn(), reset: vi.fn() }));
vi.mock('./supabase', () => ({ supabase: { auth: { resend, resetPasswordForEmail: reset } } }));
vi.mock('./auth', () => ({
  authRedirectUrl: () => 'journal://auth/callback',
  authErrorKey: () => 'auth.errors.rateLimited',
}));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('auth email resend', () => {
  it('sends only one signup request for concurrent taps and uses the app callback', async () => {
    const email = 'signup@example.com';
    resend.mockResolvedValue({ error: null });
    const first = resendEmail('signUp', email);
    expect(await resendEmail('signUp', email)).toBe('blocked');
    expect(await first).toBe('sent');
    expect(await resendEmail('signUp', email)).toBe('blocked');
    expect(resend).toHaveBeenCalledTimes(1);
    expect(resend).toHaveBeenCalledWith({
      type: 'signup',
      email,
      options: { emailRedirectTo: 'journal://auth/callback' },
    });
    expect(reset).not.toHaveBeenCalled();
  });

  it('uses an absolute deadline per address and flow after the initial send', async () => {
    vi.useFakeTimers();
    const email = 'reset@example.com';
    startEmailCooldown('reset', email);
    vi.advanceTimersByTime(59_500);
    expect(secondsUntilResend('reset', email.toUpperCase())).toBe(1);
    expect(secondsUntilResend('signUp', email)).toBe(0);
    expect(secondsUntilResend('reset', 'other@example.com')).toBe(0);
    expect(await resendEmail('reset', email)).toBe('blocked');
    vi.advanceTimersByTime(500);
    reset.mockResolvedValue({ error: null });
    expect(await resendEmail('reset', email)).toBe('sent');
    expect(reset).toHaveBeenCalledWith(email, { redirectTo: 'journal://auth/callback' });
    expect(resend).not.toHaveBeenCalled();
  });

  it('allows retry after a network failure and backs off after a 429', async () => {
    const email = 'retry@example.com';
    resend.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ error: { status: 429 } });
    expect(await resendEmail('signUp', email)).toBe('errors.network');
    expect(await resendEmail('signUp', email)).toBe('auth.errors.rateLimited');
    expect(await resendEmail('signUp', email)).toBe('blocked');
    expect(resend).toHaveBeenCalledTimes(2);
  });
});
