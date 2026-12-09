import { describe, expect, it } from 'vitest';

import {
  type ChangeStamp,
  classifyPushError,
  coalesceOutbox,
  compareChange,
  INITIAL_CURSOR,
  pullTable,
  retryDelayMs,
  tombstoneApplies,
} from './sync';

describe('compareChange', () => {
  it('orders by txid numerically, not as strings', () => {
    expect(compareChange({ txid: '9', seq: 5 }, { txid: '10', seq: 1 })).toBeLessThan(0);
  });

  it('keeps precision above 2^53', () => {
    const a = { txid: '9007199254740993', seq: 1 };
    const b = { txid: '9007199254740992', seq: 1 };
    expect(compareChange(a, b)).toBeGreaterThan(0);
  });

  it('falls back to seq inside one transaction', () => {
    expect(compareChange({ txid: '7', seq: 2 }, { txid: '7', seq: 3 })).toBeLessThan(0);
    expect(compareChange({ txid: '7', seq: 3 }, { txid: '7', seq: 3 })).toBe(0);
  });
});

describe('tombstoneApplies', () => {
  const tombstone = { txid: '100', seq: 50 };

  it('deletes a row written before the delete', () => {
    expect(tombstoneApplies({ txid: '90', seq: 10 }, tombstone)).toBe(true);
  });

  it('keeps a row re-created after the delete', () => {
    expect(tombstoneApplies({ txid: '101', seq: 51 }, tombstone)).toBe(false);
  });

  it('ignores rows that are not stored locally', () => {
    expect(tombstoneApplies(null, tombstone)).toBe(false);
  });
});

describe('pullTable', () => {
  type Page = { rows: { id: number }[]; has_more: boolean; next_txid: string; next_seq: number };

  function fakeServer(pages: Page[]) {
    const calls: ChangeStamp[] = [];
    const applied: { rows: unknown[]; next: ChangeStamp }[] = [];
    let i = 0;
    return {
      calls,
      applied,
      fetchPage: (_table: string, after: ChangeStamp) => {
        calls.push(after);
        return Promise.resolve(pages[i++]);
      },
      applyPage: (_table: string, rows: unknown[], next: ChangeStamp) => {
        applied.push({ rows, next });
        return Promise.resolve();
      },
    };
  }

  it('follows has_more and threads the cursor through every page', async () => {
    const server = fakeServer([
      { rows: [{ id: 1 }, { id: 2 }], has_more: true, next_txid: '10', next_seq: 2 },
      { rows: [{ id: 3 }], has_more: false, next_txid: '11', next_seq: 3 },
    ]);
    const cursor = await pullTable({
      table: 'tags',
      cursor: INITIAL_CURSOR,
      horizon: '20',
      ...server,
    });

    expect(cursor).toEqual({ txid: '11', seq: 3 });
    expect(server.calls).toEqual([INITIAL_CURSOR, { txid: '10', seq: 2 }]);
    expect(server.applied.map((p) => p.next)).toEqual([
      { txid: '10', seq: 2 },
      { txid: '11', seq: 3 },
    ]);
  });

  it('keeps the cursor and writes nothing when there are no changes', async () => {
    const server = fakeServer([{ rows: [], has_more: false, next_txid: '5', next_seq: 9 }]);
    const cursor = await pullTable({
      table: 'tags',
      cursor: { txid: '5', seq: 9 },
      horizon: '20',
      ...server,
    });
    expect(cursor).toEqual({ txid: '5', seq: 9 });
    expect(server.applied).toEqual([]);
  });

  it('fails instead of looping when a page does not advance', async () => {
    const stuck = { rows: [{ id: 1 }], has_more: true, next_txid: '0', next_seq: 0 };
    const server = fakeServer([stuck, stuck]);
    await expect(
      pullTable({ table: 'tags', cursor: INITIAL_CURSOR, horizon: '20', ...server }),
    ).rejects.toThrow(/did not advance/);
  });

  it('rejects a malformed response', async () => {
    const server = fakeServer([{ nope: true } as unknown as Page]);
    await expect(
      pullTable({ table: 'tags', cursor: INITIAL_CURSOR, horizon: '20', ...server }),
    ).rejects.toThrow();
  });
});

describe('coalesceOutbox', () => {
  const insert = { kind: 'insert', payload: { id: 'e1', title: 'a', mood: 3 } } as const;
  const update = (base: number | null, patch: Record<string, unknown>) =>
    ({ kind: 'update', baseRevision: base, patch }) as const;
  const del = (base: number | null) => ({ kind: 'delete', baseRevision: base }) as const;

  it('folds an update into a pending insert', () => {
    expect(coalesceOutbox(insert, update(1, { title: 'b' }))).toEqual({
      kind: 'insert',
      payload: { id: 'e1', title: 'b', mood: 3 },
    });
  });

  it('drops an insert that is deleted before it was sent', () => {
    expect(coalesceOutbox(insert, del(1))).toBeNull();
  });

  it('merges updates, later values winning, and keeps the first base revision', () => {
    expect(coalesceOutbox(update(4, { title: 'a', mood: 2 }), update(4, { title: 'b' }))).toEqual(
      update(4, { title: 'b', mood: 2 }),
    );
  });

  it('turns update + delete into a delete against the first base revision', () => {
    expect(coalesceOutbox(update(4, { title: 'a' }), del(4))).toEqual(del(4));
  });

  it('cancels delete + re-insert of a row the server already has', () => {
    expect(coalesceOutbox(del(null), { kind: 'insert', payload: {} })).toBeNull();
  });

  it('throws on sequences that can only come from a bug', () => {
    expect(() => coalesceOutbox(del(1), update(1, {}))).toThrow();
    expect(() => coalesceOutbox(del(1), del(1))).toThrow();
    expect(() => coalesceOutbox(insert, insert)).toThrow();
    expect(() => coalesceOutbox(update(1, {}), insert)).toThrow();
  });
});

describe('classifyPushError', () => {
  it('treats a duplicate insert as already applied', () => {
    expect(classifyPushError('insert', { code: '23505', status: 409 })).toBe('applied');
  });

  it('rejects a duplicate on update (e.g. a tag name clash)', () => {
    expect(classifyPushError('update', { code: '23505', status: 409 })).toBe('rejected');
  });

  it('retries transient failures', () => {
    expect(classifyPushError('update', {})).toBe('retry'); // network down
    expect(classifyPushError('update', { status: 503 })).toBe('retry');
    expect(classifyPushError('update', { status: 429 })).toBe('retry');
    expect(classifyPushError('update', { code: 'PGRST301', status: 401 })).toBe('retry');
  });

  it('rejects permanent failures', () => {
    expect(classifyPushError('insert', { code: '42501', status: 403 })).toBe('rejected');
    expect(classifyPushError('insert', { code: '23514', status: 400 })).toBe('rejected');
    expect(classifyPushError('insert', { code: '22023', status: 400 })).toBe('rejected');
    expect(classifyPushError('insert', { status: 404 })).toBe('rejected');
  });
});

describe('retryDelayMs', () => {
  it('grows exponentially up to a cap', () => {
    const max = () => 1;
    expect(retryDelayMs(1, max)).toBe(2_000);
    expect(retryDelayMs(3, max)).toBe(8_000);
    expect(retryDelayMs(30, max)).toBe(300_000);
  });

  it('never returns less than one second', () => {
    expect(retryDelayMs(5, () => 0)).toBe(1_000);
  });
});
