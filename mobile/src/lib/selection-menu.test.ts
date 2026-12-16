import { describe, expect, it } from 'vitest';

import {
  IMAGE_TAP_MESSAGE,
  pastedTextToContent,
  placeSelectionMenu,
  readImageTap,
  readSelectionRect,
  scrollToImageScript,
  SELECTION_RECT_MESSAGE,
} from './selection-menu';

describe('readSelectionRect', () => {
  const msg = (payload: unknown) => JSON.stringify({ type: SELECTION_RECT_MESSAGE, payload });

  it('reads a range, a caret and a collapse', () => {
    expect(readSelectionRect(msg({ x: 1, y: 2, width: 3, height: 4 }))).toEqual({
      x: 1,
      y: 2,
      width: 3,
      height: 4,
      caret: false,
    });
    expect(readSelectionRect(msg({ x: 1, y: 2, width: 0, height: 4, caret: true }))?.caret).toBe(
      true,
    );
    expect(readSelectionRect(msg(null))).toBeNull();
  });

  it('ignores other and malformed messages', () => {
    expect(readSelectionRect(JSON.stringify({ type: 'stateUpdate', payload: {} }))).toBeUndefined();
    expect(readSelectionRect('not json')).toBeUndefined();
    expect(readSelectionRect(msg({ x: '1', y: 2, width: 3, height: 4 }))).toBeUndefined();
  });
});

const box = { width: 360, height: 400 };
const menu = { width: 150, height: 44 };

describe('placeSelectionMenu', () => {
  it('centers the menu above the selection, where system menus go', () => {
    expect(placeSelectionMenu({ x: 100, y: 100, width: 80, height: 24 }, box, menu)).toEqual({
      left: 65,
      top: 48, // 100 - 8 gap - 44
    });
  });

  it('stays inside the left and right edges', () => {
    expect(placeSelectionMenu({ x: 0, y: 100, width: 10, height: 20 }, box, menu).left).toBe(8);
    expect(placeSelectionMenu({ x: 350, y: 100, width: 10, height: 20 }, box, menu).left).toBe(202);
  });

  it('goes below when there is no room above', () => {
    expect(placeSelectionMenu({ x: 100, y: 20, width: 80, height: 24 }, box, menu).top).toBe(52);
  });

  it('pins to the bottom edge when the selection fills the box', () => {
    const at = placeSelectionMenu({ x: 0, y: -200, width: 360, height: 900 }, box, menu);
    expect(at.top).toBe(348);
  });

  it('stays visible when the selection is scrolled out of view', () => {
    expect(placeSelectionMenu({ x: 100, y: -300, width: 80, height: 24 }, box, menu).top).toBe(8);
    expect(placeSelectionMenu({ x: 100, y: 900, width: 80, height: 24 }, box, menu).top).toBe(348);
  });
});

describe('pastedTextToContent', () => {
  it('pastes one line as text, so it joins the current paragraph', () => {
    expect(pastedTextToContent('hello')).toEqual([{ type: 'text', text: 'hello' }]);
  });

  it('pastes several lines as paragraphs, keeping blank lines', () => {
    expect(pastedTextToContent('a\r\n\nb')).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
    ]);
  });

  it('never parses markup: an image tag stays literal text', () => {
    const tag = '<img src="https://tracker.example/p.gif">';
    expect(pastedTextToContent(tag)).toEqual([{ type: 'text', text: tag }]);
  });

  it('pastes nothing for an empty clipboard', () => {
    expect(pastedTextToContent('')).toBeNull();
  });
});

describe('inline photo taps', () => {
  const ID = '0b9e5f3c-6a1d-4c2e-9f7a-1b2c3d4e5f60';

  it('reads a tapped photo id and ignores anything else', () => {
    expect(readImageTap(JSON.stringify({ type: IMAGE_TAP_MESSAGE, payload: ID }))).toBe(ID);
    expect(
      readImageTap(JSON.stringify({ type: IMAGE_TAP_MESSAGE, payload: '"];x' })),
    ).toBeUndefined();
    expect(readImageTap('nope')).toBeUndefined();
  });

  it('only builds a scroll script for a real id (it is injected into the page)', () => {
    expect(scrollToImageScript(ID)).toContain(`attachment:${ID}`);
    expect(scrollToImageScript("x'); alert(1); ('")).toBe('true;');
  });
});
