/** Screens for signed-out visitors. A signed-in visitor is sent home. */
const GUEST = new Set(['/sign-in', '/sign-up', '/check-email', '/forgot-password']);
/** Reached from email links whatever the session state; never redirected. */
const OPEN = new Set(['/auth/callback', '/reset-password']);

/** Where to redirect a request for `pathname`, or null to let it through. */
export function routeFor(pathname: string, signedIn: boolean): string | null {
  if (OPEN.has(pathname)) return null;
  if (GUEST.has(pathname)) return signedIn ? '/' : null;
  return signedIn ? null : '/sign-in';
}
