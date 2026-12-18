// The journal lock's settings for one account in this browser: a salted
// PBKDF2 hash of the passcode, the optional fingerprint/face credential id,
// and the wrong-attempt counter. Like mobile's app lock it hides the journal;
// it does not encrypt it (docs/SECURITY.md, "Journal lock on web"). Anyone
// who can read this browser's storage can read the journal itself, so the
// hash only has to keep the passcode from being shown in the clear.

export type LockStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type LockRecord = {
  v: 1;
  salt: string;
  hash: string;
  iterations: number;
  credentialId: string | null;
  failed: number;
  blockedUntil: number;
};

export type CheckResult = { ok: true } | { ok: false; retryAt: number | null };

/** OWASP's 2023 figure for PBKDF2-HMAC-SHA512: a fraction of a second per check. */
const ITERATIONS = 210_000;

const key = (userId: string) => `journal-lock.${userId}`;

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(passcode: string, salt: Uint8Array, iterations: number): Promise<string> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-512', salt: salt as BufferSource, iterations },
    material,
    512,
  );
  return toBase64(new Uint8Array(bits));
}

function read(storage: LockStorage, userId: string): LockRecord | null {
  try {
    const record = JSON.parse(storage.getItem(key(userId)) ?? 'null') as LockRecord | null;
    return record?.v === 1 ? record : null;
  } catch {
    return null; // unreadable or storage blocked: no lock to apply
  }
}

function write(storage: LockStorage, userId: string, record: LockRecord): void {
  storage.setItem(key(userId), JSON.stringify(record));
}

/**
 * How long to refuse every passcode after `failed` wrong ones in a row. A
 * few typos cost nothing; guessing then slows down, doubling each time.
 */
export function lockoutMs(failed: number): number {
  if (failed < 5) return 0;
  return Math.min(30_000 * 2 ** (failed - 5), 15 * 60_000);
}

export function isLockOn(storage: LockStorage, userId: string): boolean {
  return read(storage, userId) !== null;
}

/** Turns the lock on, or changes the passcode. Keeps a fingerprint credential. */
export async function setPasscode(
  storage: LockStorage,
  userId: string,
  passcode: string,
): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  write(storage, userId, {
    v: 1,
    salt: toBase64(salt),
    hash: await derive(passcode, salt, ITERATIONS),
    iterations: ITERATIONS,
    credentialId: read(storage, userId)?.credentialId ?? null,
    failed: 0,
    blockedUntil: 0,
  });
}

/** Checks a passcode; while waiting after wrong ones, refuses without checking. */
export async function checkPasscode(
  storage: LockStorage,
  userId: string,
  passcode: string,
  now: number,
): Promise<CheckResult> {
  const record = read(storage, userId);
  if (!record) return { ok: true };
  if (now < record.blockedUntil) return { ok: false, retryAt: record.blockedUntil };

  const hash = await derive(passcode, fromBase64(record.salt), record.iterations);
  if (hash === record.hash) {
    write(storage, userId, { ...record, failed: 0, blockedUntil: 0 });
    return { ok: true };
  }
  const failed = record.failed + 1;
  const wait = lockoutMs(failed);
  const blockedUntil = wait > 0 ? now + wait : 0;
  write(storage, userId, { ...record, failed, blockedUntil });
  return { ok: false, retryAt: wait > 0 ? blockedUntil : null };
}

export function credentialId(storage: LockStorage, userId: string): string | null {
  return read(storage, userId)?.credentialId ?? null;
}

/** Remembers (or with null, drops) the fingerprint/face credential. Lock must be on. */
export function setCredentialId(storage: LockStorage, userId: string, id: string | null): void {
  const record = read(storage, userId);
  if (record) write(storage, userId, { ...record, credentialId: id });
}

/** Turns the lock off for the account in this browser. */
export function forgetLock(storage: LockStorage, userId: string): void {
  storage.removeItem(key(userId));
}
