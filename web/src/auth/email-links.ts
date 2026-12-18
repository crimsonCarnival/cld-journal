import {
  authErrorKey,
  cooldownKey,
  secondsUntilResend,
  startEmailCooldown,
  type AuthErrorKey,
  type EmailKind,
} from '@journal/data';

import { getSupabase } from '@/supabase/browser-client';

/**
 * Where email links land. Reset links carry `next=/reset-password`; the
 * callback only follows allowlisted targets (callback-target.ts). Both URLs
 * match `additional_redirect_urls` in supabase/config.jsonc.
 */
export function authRedirectUrl(kind: EmailKind): string {
  const url = new URL('/auth/callback', window.location.origin);
  if (kind === 'reset') url.searchParams.set('next', '/reset-password');
  return url.toString();
}

const pending = new Set<string>();

/** Web twin of mobile's resendEmail: one request at a time, 60 s cooldown. */
export async function resendEmail(
  kind: EmailKind,
  email: string,
): Promise<AuthErrorKey | 'sent' | 'blocked'> {
  const id = cooldownKey(kind, email);
  if (pending.has(id) || secondsUntilResend(kind, email)) return 'blocked';
  pending.add(id);
  try {
    const auth = getSupabase().auth;
    const redirect = authRedirectUrl(kind);
    const { error } =
      kind === 'reset'
        ? await auth.resetPasswordForEmail(email, { redirectTo: redirect })
        : await auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirect } });
    if (!error || error.status === 429) startEmailCooldown(kind, email);
    return error ? authErrorKey(error) : 'sent';
  } catch {
    return 'errors.network';
  } finally {
    pending.delete(id);
  }
}
