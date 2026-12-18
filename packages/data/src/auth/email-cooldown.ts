export type EmailKind = 'signUp' | 'reset';

// Keep the deadline across navigation. Supabase enforces its own limits.
const deadlines = new Map<string, number>();

/** One cooldown per flow and address; addresses compare trimmed and lowercased. */
export function cooldownKey(kind: EmailKind, email: string): string {
  return kind + ':' + email.trim().toLowerCase();
}

export function startEmailCooldown(kind: EmailKind, email: string): void {
  const now = Date.now();
  for (const [id, until] of deadlines) {
    if (until <= now) deadlines.delete(id);
  }
  deadlines.set(cooldownKey(kind, email), now + 60_000);
}

export function secondsUntilResend(kind: EmailKind, email: string): number {
  const until = deadlines.get(cooldownKey(kind, email)) ?? 0;
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}
