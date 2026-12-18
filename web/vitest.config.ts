import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Unit tests. DOM-dependent tests opt in with `// @vitest-environment jsdom`.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    // Load the shared test database (node:sqlite) from Node, not through the
    // jsdom (client) pipeline, which refuses Node built-ins.
    server: { deps: { external: [/test-db/] } },
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
