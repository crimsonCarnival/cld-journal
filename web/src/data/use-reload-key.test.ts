// @vitest-environment jsdom
import { useSyncStatus } from '@journal/data';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useReloadKey } from './use-reload-key';

describe('useReloadKey', () => {
  it('changes after a sync finishes and when the window regains focus', () => {
    const { result } = renderHook(() => useReloadKey());
    const first = result.current;

    act(() => useSyncStatus.setState({ lastSyncedAt: '2026-12-16T10:00:00Z' }));
    const afterSync = result.current;
    expect(afterSync).not.toBe(first);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(result.current).not.toBe(afterSync);
  });
});
