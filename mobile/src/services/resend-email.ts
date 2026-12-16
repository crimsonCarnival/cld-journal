import { authErrorKey, authRedirectUrl } from './auth';
import { supabase } from './supabase';

export type EmailKind = 'signUp' | 'reset';

// Keep the deadline across navigation. Supabase enforces its own limits.
const deadlines = new Map<string, number>();
const pending = new Set<string>();

function key(kind: EmailKind, email: string) {
  return kind + ':' + email.trim().toLowerCase();
}

export function startEmailCooldown(kind: EmailKind, email: string) {
  const now = Date.now();
  for (const [id, until] of deadlines) {
    if (until <= now) deadlines.delete(id);
  }
  deadlines.set(key(kind, email), now + 60_000);
}

export function secondsUntilResend(kind: EmailKind, email: string) {
  const until = deadlines.get(key(kind, email)) ?? 0;
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

export async function resendEmail(kind: EmailKind, email: string) {
  const id = key(kind, email);
  if (pending.has(id) || secondsUntilResend(kind, email)) return 'blocked';
  pending.add(id);
  try {
    const redirect = authRedirectUrl();
    const { error } =
      kind === 'reset'
        ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect })
        : await supabase.auth.resend({
            type: 'signup',
            email,
            options: { emailRedirectTo: redirect },
          });
    if (!error || error.status === 429) startEmailCooldown(kind, email);
    return error ? authErrorKey(error) : 'sent';
  } catch {
    return 'errors.network' as const;
  } finally {
    pending.delete(id);
  }
}
