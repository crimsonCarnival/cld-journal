/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

import { createDbHost } from './db-host';
import type { DbRequest } from './db-protocol';

// The database lives in this worker: OPFS synchronous access handles (which
// the SAH pool VFS needs) exist only in workers, and queries never block the
// page. No COOP/COEP headers are needed for this VFS.
const host = sqlite3InitModule().then((sqlite3) => createDbHost(sqlite3, 'opfs-sahpool'));

self.onmessage = (event: MessageEvent<DbRequest>) => {
  void host
    .then((handle) => handle(event.data))
    .catch(() => ({ id: event.data.id, ok: false as const, code: 'init-failed' }))
    .then((response) => self.postMessage(response));
};
