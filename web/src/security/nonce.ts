/**
 * The CSP nonce of this page, read from the style tag the root layout
 * renders with it. Browsers hide the attribute once the page has loaded but
 * keep the property, so both are read.
 */
export function cspNonce(): string | undefined {
  const style = document.querySelector<HTMLStyleElement>('style[nonce]');
  return style?.nonce || style?.getAttribute('nonce') || undefined;
}
