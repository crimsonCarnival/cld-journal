/** Ambient color fixed behind the content, as on mobile (GlassBackdrop). */
export function GlassBackdrop() {
  return <div aria-hidden className="glass-backdrop pointer-events-none fixed inset-0 -z-10" />;
}

/** Frosted surface for floating chrome (navigation, toolbars). */
export const glassPanel =
  'border border-glass-edge bg-glass backdrop-blur-xl backdrop-saturate-150';
