// Runs EAS CLI without git. This repository uses SHA-256 object format, and
// EAS rejects its 64-character commit hashes ("gitCommitHash" length must be
// 40 characters long). EAS_NO_VCS packages the folder instead (still honoring
// .gitignore), and EAS_PROJECT_ROOT uploads the whole monorepo so the
// workspace packages are part of the build.
//
// Usage: pnpm eas build --platform android --profile preview
// Builds whatever is on disk, uncommitted changes included.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const result = spawnSync('npx', ['eas-cli@latest', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, EAS_NO_VCS: '1', EAS_PROJECT_ROOT: repoRoot },
});
process.exit(result.status ?? 1);
