import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Shared packages are source-only TypeScript (docs/ARCHITECTURE.md).
  transpilePackages: ['@journal/core', '@journal/data', '@journal/design-tokens', '@journal/i18n'],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
