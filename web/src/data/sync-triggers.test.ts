// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { bindSyncTriggers } from './sync-triggers';

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('bindSyncTriggers', () => {
  it('syncs when the page becomes visible and when the network returns', () => {
    const syncNow = vi.fn();
    const unbind = bindSyncTriggers({ doc: document, win: window }, syncNow);

    setVisibility('hidden');
    expect(syncNow).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(syncNow).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    expect(syncNow).toHaveBeenCalledTimes(2);

    unbind();
    setVisibility('visible');
    window.dispatchEvent(new Event('online'));
    expect(syncNow).toHaveBeenCalledTimes(2);
  });
});
