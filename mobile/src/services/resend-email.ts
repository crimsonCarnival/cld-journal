import { cooldownKey, secondsUntilResend, startEmailCooldown, type EmailKind } from '@journal/data';

import { authErrorKey, authRedirectUrl } from './auth';
import { supabase } from './supabase';

export { secondsUntilResend, startEmailCooldown, type EmailKind };

const pending = new Set<string>();

export async function resendEmail(kind: EmailKind, email: string) {
  const id = cooldownKey(kind, email);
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
