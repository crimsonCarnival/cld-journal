/** A selection's box in the editor WebView. `caret` is a collapsed cursor shown by a double tap. */
export type SelectionRect = { x: number; y: number; width: number; height: number; caret: boolean };
export type Size = { width: number; height: number };

const MARGIN = 8;
const GAP = 8;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/**
 * Where the menu goes, as offsets inside the editor box. The box already ends
 * above the keyboard, so staying inside it keeps the menu visible.
 *
 * The native selection menu is turned off (it would duplicate Copy/Paste), so
 * this menu takes its usual place above the selection, below it when there is
 * no room, and pins to the bottom edge when the selection is taller than the box.
 */
export function placeSelectionMenu(
  selection: Omit<SelectionRect, 'caret'>,
  box: Size,
  menu: Size,
): { left: number; top: number } {
  const left = clamp(
    selection.x + selection.width / 2 - menu.width / 2,
    MARGIN,
    box.width - menu.width - MARGIN,
  );
  const bottomLimit = box.height - menu.height - MARGIN;

  const above = selection.y - GAP - menu.height;
  const below = selection.y + selection.height + GAP;
  const top = above >= MARGIN ? above : below <= bottomLimit ? below : bottomLimit;

  return { left, top: clamp(top, MARGIN, bottomLimit) };
}

/** Message types the injected script posts from the editor WebView. */
export const SELECTION_RECT_MESSAGE = 'journal-selection-rect';
export const IMAGE_TAP_MESSAGE = 'journal-image-tap';

/**
 * Runs inside the editor WebView. Adds an "img-src data:" policy, then posts
 * coordinates only, never text:
 * - the box of a non-empty selection whenever it changes or scrolls;
 * - on a double tap: a word under the finger is selected (then reported as a
 *   range); on empty space the caret is reported with `caret: true`, so the
 *   menu can offer Paste;
 * - null once the selection collapses or the caret moves away;
 * - the attachment id of an inline photo that was tapped (ADR 0002).
 * Idempotent: a reloaded page injects it again.
 */
export const SELECTION_RECT_SCRIPT = `(function () {
  if (window.__journalSelectionRect) return true;
  window.__journalSelectionRect = true;
  // Images only from data: URIs (ADR 0002): a pasted remote image is never fetched.
  var csp = document.createElement('meta');
  csp.httpEquiv = 'Content-Security-Policy';
  csp.content = "img-src data:";
  document.head.appendChild(csp);
  var frame = 0, last = '', caretAt = null, lastTap = null;
  function post(payload) {
    var data = JSON.stringify({ type: '${SELECTION_RECT_MESSAGE}', payload: payload });
    if (data === last || !window.ReactNativeWebView) return;
    last = data;
    window.ReactNativeWebView.postMessage(data);
  }
  function boxOf(range) {
    var r = range.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      var node = range.startContainer;
      var el = node.nodeType === 1 ? node : node.parentElement;
      if (el) r = el.getBoundingClientRect();
    }
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }
  function send() {
    frame = 0;
    var s = document.getSelection();
    if (!s || s.rangeCount === 0) return post(null);
    if (!s.isCollapsed) {
      caretAt = null;
      var b = boxOf(s.getRangeAt(0));
      b.caret = false;
      return post(b);
    }
    if (caretAt && caretAt.node === s.anchorNode && caretAt.offset === s.anchorOffset) {
      var c = boxOf(s.getRangeAt(0));
      c.caret = true;
      return post(c);
    }
    caretAt = null;
    post(null);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(send);
  }
  function onDoubleTap() {
    var s = document.getSelection();
    if (!s || s.rangeCount === 0) return;
    if (s.isCollapsed && s.modify) {
      var node = s.anchorNode, offset = s.anchorOffset;
      var text = node && node.nodeType === 3 ? node.data : '';
      var near = text.charAt(offset) + text.charAt(offset - 1);
      if (/\\S/.test(near)) {
        s.modify('move', 'backward', 'word');
        s.modify('extend', 'forward', 'word');
      }
    }
    if (s.isCollapsed) caretAt = { node: s.anchorNode, offset: s.anchorOffset };
    last = '';
    schedule();
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && /^attachment:[0-9a-f-]{36}$/i.test(t.title || '')) {
      lastTap = null;
      var tap = JSON.stringify({ type: '${IMAGE_TAP_MESSAGE}', payload: t.title.slice(11) });
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(tap);
      return;
    }
    var now = Date.now();
    if (lastTap && now - lastTap.t < 350 &&
        Math.abs(e.clientX - lastTap.x) < 30 && Math.abs(e.clientY - lastTap.y) < 30) {
      lastTap = null;
      setTimeout(onDoubleTap, 0);
    } else {
      lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
  }, true);
  document.addEventListener('selectionchange', schedule);
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  return true;
})();`;

/** The rect from a WebView message, or undefined if it is some other message. */
export function readSelectionRect(data: string): SelectionRect | null | undefined {
  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (typeof message !== 'object' || message === null) return undefined;
  const { type, payload } = message as { type?: unknown; payload?: unknown };
  if (type !== SELECTION_RECT_MESSAGE) return undefined;
  if (payload === null) return null;
  if (typeof payload !== 'object') return undefined;
  const { x, y, width, height, caret } = payload as Record<string, unknown>;
  return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))
    ? ({ x, y, width, height, caret: caret === true } as SelectionRect)
    : undefined;
}

type TextNode = { type: 'text'; text: string };
type ParagraphNode = { type: 'paragraph'; content?: TextNode[] };

/**
 * Clipboard text as editor content. Built as JSON nodes, never passed as a
 * string: TenTap's insertContent parses strings as HTML, so pasted markup
 * such as a remote <img> would be rendered (and fetched) in the WebView.
 */
export function pastedTextToContent(text: string): TextNode[] | ParagraphNode[] | null {
  if (text === '') return null;
  const lines = text.split(/\r\n|\r|\n/);
  if (lines.length === 1) return [{ type: 'text', text }];
  return lines.map((line): ParagraphNode =>
    line === ''
      ? { type: 'paragraph' }
      : { type: 'paragraph', content: [{ type: 'text', text: line }] },
  );
}

/** The attachment id of a tapped inline photo, or undefined for any other message. */
export function readImageTap(data: string): string | undefined {
  try {
    const message: unknown = JSON.parse(data);
    if (typeof message !== 'object' || message === null) return undefined;
    const { type, payload } = message as { type?: unknown; payload?: unknown };
    return type === IMAGE_TAP_MESSAGE && typeof payload === 'string' && UUID.test(payload)
      ? payload
      : undefined;
  } catch {
    return undefined;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Scrolls the editor to an inline photo ("Show in text" in the viewer). */
export function scrollToImageScript(attachmentId: string): string {
  if (!UUID.test(attachmentId)) return 'true;';
  return `(function () {
  var img = document.querySelector('img[title="attachment:${attachmentId}"]');
  if (img) img.scrollIntoView({ block: 'center', behavior: 'smooth' });
  return true;
})();`;
}
