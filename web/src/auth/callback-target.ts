/** Where /auth/callback may send the user. Exact matches only: no open redirect. */
const ALLOWED = new Set(['/reset-password']);

export function callbackTarget(next: string | null): string {
  return next !== null && ALLOWED.has(next) ? next : '/';
}
