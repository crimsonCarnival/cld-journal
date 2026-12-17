// Shared-package rules, plus two relaxations for code moved unchanged from
// mobile/ (which lints with eslint-config-expo): non-null assertions (mostly
// test lookups) and `_`-prefixed unused destructured values.
import root from '../../eslint.config.mjs';

export default [
  ...root,
  {
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { varsIgnorePattern: '^_', argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
];
