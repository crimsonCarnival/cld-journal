// Lint config for shared packages (packages/*). The mobile app has its own
// config (eslint-config-expo) because it needs React Native / Expo rules.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'mobile/**',
      'web/**',
      'supabase/**',
      '**/database.types.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'error',
    },
  },
);
