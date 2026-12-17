import { execSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';

import { createClient } from '@supabase/supabase-js';

/** `KEY=value` lines (supabase status -o env) as an object. */
function parseEnv(text: string): Record<string, string> {
  return Object.fromEntries(
    text
      .split(/\r?\n/)
      .map((line) => line.match(/^([A-Z0-9_]+)="?(.*?)"?$/))
      .filter((m): m is RegExpMatchArray => m !== null)
      .map((m) => [m[1]!, m[2]!]),
  );
}

/**
 * Creates a confirmed throwaway account on the LOCAL Supabase stack and hands
 * its credentials to the tests through the environment. The service-role
 * key never leaves this process and nothing is printed. Returns the
 * teardown, which deletes the account (and with it its rows).
 */
export default async function globalSetup() {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    const status = parseEnv(
      execSync('pnpm exec supabase status -o env', {
        cwd: path.resolve(process.cwd(), '..'),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    );
    url ??= status.API_URL;
    serviceKey ??= status.SERVICE_ROLE_KEY;
  }
  if (!url || !serviceKey) throw new Error('E2E: start the local stack first (pnpm db:start).');

  // Never against a hosted project: the admin API can do anything there.
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('E2E: refusing to run against a non-local Supabase URL.');
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const email = `e2e-${randomUUID()}@example.test`;
  const password = randomBytes(18).toString('base64url');
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error('E2E: could not create the test account.');

  process.env.E2E_EMAIL = email;
  process.env.E2E_PASSWORD = password;

  const userId = data.user.id;
  return async () => {
    await admin.auth.admin.deleteUser(userId);
  };
}
