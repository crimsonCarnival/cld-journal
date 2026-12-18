// Fingerprint/face unlock through WebAuthn: the browser asks the computer's
// own authenticator (Windows Hello, Touch ID) to verify the user. Nothing is
// sent to a server. As with the passcode, this gates the screen and does not
// encrypt anything, so the assertion's signature is not checked: whoever
// could forge one could read the journal's storage directly anyway. What is
// checked is that the stored credential answered and that the authenticator
// verified the user (not just a tap).

/** Flags byte of authenticatorData, after the 32-byte rpIdHash. */
const FLAGS = 32;
const USER_VERIFIED = 0x04;
const TIMEOUT = 60_000;

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

/** Whether this computer has a built-in authenticator that verifies the user. */
export async function biometricAvailable(): Promise<boolean> {
  try {
    if (typeof PublicKeyCredential === 'undefined' || !PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** Creates a credential on this computer; its id, or null if cancelled or refused. */
export async function registerBiometric(appName: string, email: string): Promise<string | null> {
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        rp: { name: appName },
        // Random, not the account id: nothing about the account reaches the authenticator but the email label.
        user: { id: random(16), name: email, displayName: email },
        challenge: random(32),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'discouraged',
        },
        attestation: 'none',
        timeout: TIMEOUT,
      },
    })) as PublicKeyCredential | null;
    return credential ? toBase64Url(new Uint8Array(credential.rawId)) : null;
  } catch {
    return null;
  }
}

/** Asks the user to verify with the stored credential. */
export async function verifyBiometric(credentialId: string): Promise<boolean> {
  try {
    const expected = fromBase64Url(credentialId);
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: 'public-key', id: expected.buffer as ArrayBuffer }],
        userVerification: 'required',
        timeout: TIMEOUT,
      },
    })) as PublicKeyCredential | null;
    if (!assertion) return false;
    if (toBase64Url(new Uint8Array(assertion.rawId)) !== credentialId) return false;
    const data = new Uint8Array(
      (assertion.response as AuthenticatorAssertionResponse).authenticatorData,
    );
    return ((data[FLAGS] ?? 0) & USER_VERIFIED) !== 0;
  } catch {
    return false;
  }
}
