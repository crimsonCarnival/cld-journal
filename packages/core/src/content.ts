// Rules for stored rich text (ADR 0001). Entries are Tiptap/ProseMirror JSON.
// This module is the single allowlist for both clients: what is not listed
// here is dropped on load and on save. The list matches what the mobile
// editor (TenTap's prebuilt bundle) can produce, minus images, so typing a
// shortcut like `code` or "- [ ]" never loses text.
import type { RichTextDoc } from './entry';

export type RichTextMark = { type: string; attrs?: Record<string, unknown> };
export type RichTextNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
  text?: string;
  marks?: RichTextMark[];
};

const BLOCK_NODES = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'taskList',
  'taskItem',
] as const;
// No 'image': a pasted image can point at a remote URL that the editor
// WebView would load (tracking, IP leak). Images arrive in M5 through the
// private bucket.
const INLINE_NODES = ['text', 'hardBreak'] as const;
const MARKS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'link',
  'code',
  'highlight',
  'textStyle',
] as const;

// Colors from the highlight and text-color marks: hex or rgb()/rgba() only,
// never arbitrary CSS.
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.\s,%]+\))$/i;

const ALLOWED_NODES = new Set<string>([...BLOCK_NODES, ...INLINE_NODES]);
const ALLOWED_MARKS = new Set<string>(MARKS);

// javascript:, data:, file: and friends can run code or read local files when
// a link is opened. Only these are kept.
const SAFE_LINK = /^(https?:|mailto:)/i;

export function isSafeHref(href: unknown): href is string {
  return typeof href === 'string' && SAFE_LINK.test(href.trim());
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Only the attributes we know, with validated values. Everything else is dropped. */
function cleanNodeAttrs(type: string, attrs: unknown): Record<string, unknown> | undefined {
  if (!isRecord(attrs)) return undefined;
  if (type === 'heading') {
    const level = attrs.level;
    return {
      level:
        Number.isInteger(level) && (level as number) >= 1 && (level as number) <= 6 ? level : 1,
    };
  }
  if (type === 'orderedList' && Number.isInteger(attrs.start) && (attrs.start as number) >= 1) {
    return { start: attrs.start };
  }
  if (type === 'taskItem') return { checked: attrs.checked === true };
  return undefined;
}

/** `{ color }` if the mark carries a safe color, else no attrs. */
function colorAttrs(attrs: unknown): { attrs?: { color: string } } {
  const color = isRecord(attrs) ? attrs.color : undefined;
  return typeof color === 'string' && SAFE_COLOR.test(color.trim())
    ? { attrs: { color: color.trim() } }
    : {};
}

type Counter = { dropped: number };

function cleanMarks(marks: unknown, counter: Counter): RichTextMark[] | undefined {
  if (!Array.isArray(marks)) return undefined;
  const kept: RichTextMark[] = [];
  for (const mark of marks) {
    if (!isRecord(mark) || typeof mark.type !== 'string' || !ALLOWED_MARKS.has(mark.type)) {
      counter.dropped++;
      continue;
    }
    if (mark.type === 'link') {
      const href = isRecord(mark.attrs) ? mark.attrs.href : undefined;
      if (!isSafeHref(href)) {
        counter.dropped++;
        continue;
      }
      kept.push({ type: 'link', attrs: { href: href.trim() } });
      continue;
    }
    if (mark.type === 'highlight' || mark.type === 'textStyle') {
      const color = colorAttrs(mark.attrs);
      // A text style without a color carries nothing; drop it quietly.
      if (mark.type === 'textStyle' && !color.attrs) continue;
      kept.push({ type: mark.type, ...color });
      continue;
    }
    kept.push({ type: mark.type });
  }
  return kept.length > 0 ? kept : undefined;
}

function cleanNode(node: unknown, counter: Counter): RichTextNode | null {
  if (!isRecord(node) || typeof node.type !== 'string' || !ALLOWED_NODES.has(node.type)) {
    counter.dropped++;
    return null;
  }
  const type = node.type;
  if (type === 'text') {
    if (typeof node.text !== 'string' || node.text.length === 0) {
      counter.dropped++;
      return null;
    }
    const marks = cleanMarks(node.marks, counter);
    return marks ? { type, text: node.text, marks } : { type, text: node.text };
  }

  const out: RichTextNode = { type };
  const attrs = cleanNodeAttrs(type, node.attrs);
  if (attrs) out.attrs = attrs;
  if (Array.isArray(node.content)) {
    const content = node.content
      .map((child) => cleanNode(child, counter))
      .filter((child): child is RichTextNode => child !== null);
    if (content.length > 0) out.content = content;
  }
  return out;
}

export type SanitizeResult = { doc: RichTextDoc; dropped: number };

/**
 * Returns a copy of `input` with only allowlisted nodes, marks and
 * attributes. `dropped` counts what was removed, so the caller can tell the
 * user that some formatting from a newer app version was not kept.
 */
export function sanitizeDoc(input: unknown): SanitizeResult {
  const counter: Counter = { dropped: 0 };
  const children =
    isRecord(input) && input.type === 'doc' && Array.isArray(input.content) ? input.content : [];
  if (!isRecord(input) || input.type !== 'doc') counter.dropped++;

  const content = children
    .map((child) => cleanNode(child, counter))
    .filter((child): child is RichTextNode => child !== null);
  return {
    doc: { type: 'doc', content: content.length > 0 ? content : [{ type: 'paragraph' }] },
    dropped: counter.dropped,
  };
}

const BLOCK_SET = new Set<string>(BLOCK_NODES);

/**
 * Plain text for search and previews (content_text). Blocks are separated by
 * newlines; marks are ignored.
 */
export function plainTextOf(doc: RichTextDoc): string {
  const blocks: string[] = [];
  let line = '';

  const walk = (node: RichTextNode) => {
    if (node.type === 'text') {
      line += node.text ?? '';
      return;
    }
    if (node.type === 'hardBreak') {
      line += '\n';
      return;
    }
    const isBlock = BLOCK_SET.has(node.type);
    if (isBlock && line) {
      blocks.push(line);
      line = '';
    }
    node.content?.forEach(walk);
    if (isBlock && line) {
      blocks.push(line);
      line = '';
    }
  };
  (doc.content as RichTextNode[] | undefined)?.forEach(walk);
  if (line) blocks.push(line);
  return blocks.join('\n').trim();
}

/** True when the document has no visible text (an untouched new entry). */
export function isEmptyDoc(doc: RichTextDoc): boolean {
  return plainTextOf(doc).length === 0;
}
