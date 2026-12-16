type IntArray = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array;

export type WebCryptoImpl = {
  getRandomValues: <T extends IntArray>(array: T) => T;
  sha256: (data: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer>;
};

type CryptoLike = {
  getRandomValues?: unknown;
  subtle?: { digest?: unknown };
};

/** Adds getRandomValues and subtle.digest('SHA-256') where they are missing; never replaces. */
export function installWebCrypto(target: { crypto?: unknown }, impl: WebCryptoImpl): void {
  const crypto = (target.crypto ?? {}) as CryptoLike;
  if (typeof crypto.getRandomValues !== 'function') {
    crypto.getRandomValues = impl.getRandomValues;
  }
  if (typeof crypto.subtle?.digest !== 'function') {
    crypto.subtle = {
      ...crypto.subtle,
      digest: (algorithm: unknown, data: BufferSource) => {
        const name =
          typeof algorithm === 'string' ? algorithm : (algorithm as { name?: string }).name;
        if (name?.toUpperCase() !== 'SHA-256') {
          return Promise.reject(new Error(`Unsupported digest: ${String(name)}`));
        }
        // Copied, so the digest never sees a shared or resizable buffer.
        const bytes = new Uint8Array(
          ArrayBuffer.isView(data)
            ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
            : new Uint8Array(data),
        );
        return impl.sha256(bytes);
      },
    };
  }
  if (target.crypto === undefined) target.crypto = crypto;
}
