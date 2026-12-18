// Platform-free storage and sync, shared by the mobile and web clients.
// Each app supplies its own SqlDb (expo-sqlite on mobile, sqlite-wasm on web)
// and its own Supabase client. node:sqlite's test database is exported
// separately (`@journal/data/test-db`) so app bundles never include it.
export * from './storage/attachments';
export * from './storage/conflicts';
export * from './storage/emotions';
export * from './storage/entries';
export * from './storage/export';
export * from './storage/outbox';
export * from './storage/preferences';
export * from './storage/remote';
export * from './storage/schema';
export * from './storage/search';
export * from './storage/sql';
export * from './storage/tags';
export * from './sync/attachment-sync';
export * from './sync/autosave';
export * from './sync/retry-sync';
export * from './sync/supabase-sync-api';
export * from './sync/sync-engine';
export * from './sync/sync-status';
export * from './sync/syncer';
export * from './auth/account-deletion';
export * from './auth/auth-errors';
export * from './auth/auth-forms';
export * from './auth/email-cooldown';
export * from './auth/sign-in-submit';
