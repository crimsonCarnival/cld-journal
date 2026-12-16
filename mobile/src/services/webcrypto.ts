import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';

import { installWebCrypto } from './webcrypto-install';

// supabase-js builds the PKCE verifier with crypto.getRandomValues and the
// challenge with crypto.subtle.digest. React Native has neither, and then
// auth-js silently falls back to Math.random and the "plain" method, which
// lets anyone who sees the email link's code also redeem it. This fills in
// only what is missing, from expo-crypto's native implementations.
// Imported for its side effect before the Supabase client is created.

installWebCrypto(globalThis as { crypto?: unknown }, {
  getRandomValues: (array) => getRandomValues(array),
  sha256: (data) => digest(CryptoDigestAlgorithm.SHA256, data),
});
