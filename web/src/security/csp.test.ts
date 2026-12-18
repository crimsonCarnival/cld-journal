import { describe, expect, it } from 'vitest';

import { buildCsp } from './csp';

const directives = (policy: string) =>
  new Map(
    policy
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name = '', ...values] = d.split(/\s+/);
        return [name, values.join(' ')];
      }),
  );

describe('buildCsp', () => {
  const policy = buildCsp('abc', 'https://x.supabase.co', { dev: false });

  it('has exactly the expected directives', () => {
    expect(Object.fromEntries(directives(policy))).toEqual({
      'default-src': "'self'",
      'script-src': "'self' 'nonce-abc' 'strict-dynamic' 'wasm-unsafe-eval'",
      'style-src': "'self' 'nonce-abc'",
      'connect-src': "'self' https://x.supabase.co wss://x.supabase.co",
      'img-src': "'self' blob: data: https://x.supabase.co",
      'font-src': "'self' https://res.cloudinary.com https://fonts.gstatic.com",
      'worker-src': "'self' blob:",
      'frame-ancestors': "'none'",
      'base-uri': "'none'",
      'form-action': "'self'",
      'object-src': "'none'",
    });
  });

  it('never allows eval or inline code in production', () => {
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toContain("'unsafe-inline'");
  });

  it('allows eval only in development, for the Next dev overlay', () => {
    const dev = buildCsp('abc', 'https://x.supabase.co', { dev: true });
    expect(directives(dev).get('script-src')).toContain("'unsafe-eval'");
  });

  it('allows inline styles only in development, for the Next dev tools', () => {
    const dev = buildCsp('abc', 'https://x.supabase.co', { dev: true });
    // A nonce makes browsers ignore 'unsafe-inline', so dev drops it here.
    expect(directives(dev).get('style-src')).toBe("'self' 'unsafe-inline'");
  });

  it('uses ws: for a local http Supabase URL', () => {
    const local = buildCsp('abc', 'http://127.0.0.1:55321', { dev: false });
    expect(directives(local).get('connect-src')).toBe(
      "'self' http://127.0.0.1:55321 ws://127.0.0.1:55321",
    );
  });
});
