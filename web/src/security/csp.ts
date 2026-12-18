import { FONT_URLS } from '@journal/design-tokens';

const fontOrigins = [...new Set(Object.values(FONT_URLS).map((url) => new URL(url).origin))];

/**
 * The Content-Security-Policy for every page. An XSS bug here would expose
 * the session and the whole local journal, so: no inline code without the
 * per-request nonce, network access only to our Supabase project, nothing
 * framing us. `'wasm-unsafe-eval'` lets SQLite's WebAssembly compile; it
 * does not allow JavaScript eval.
 */
export function buildCsp(nonce: string, supabaseUrl: string, { dev }: { dev: boolean }): string {
  const api = new URL(supabaseUrl);
  const socket = `${api.protocol === 'https:' ? 'wss:' : 'ws:'}//${api.host}`;
  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    [
      'script-src',
      [
        "'self'",
        `'nonce-${nonce}'`,
        "'strict-dynamic'",
        "'wasm-unsafe-eval'",
        // React needs eval in development only (error stacks in the overlay).
        ...(dev ? ["'unsafe-eval'"] : []),
      ],
    ],
    // The Next dev tools inject inline styles; a nonce would make browsers
    // ignore 'unsafe-inline', so development swaps one for the other.
    ['style-src', ["'self'", dev ? "'unsafe-inline'" : `'nonce-${nonce}'`]],
    ['connect-src', ["'self'", api.origin, socket]],
    ['img-src', ["'self'", 'blob:', 'data:', api.origin]],
    ['font-src', ["'self'", ...fontOrigins]],
    ['worker-src', ["'self'", 'blob:']],
    ['frame-ancestors', ["'none'"]],
    ['base-uri', ["'none'"]],
    ['form-action', ["'self'"]],
    ['object-src', ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}
