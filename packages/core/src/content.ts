// Rules for stored rich text (ADR 0001). Entries are Tiptap/ProseMirror JSON.
// This module is the single allowlist for both clients: what is not listed
// here is dropped on load and on save. The list matches what the mobile
// editor (TenTap's prebuilt bundle) can produce, so typing a shortcut like
// `code` or "- [ ]" never loses text. Images are kept only as references to
// attachments (ADR 0002).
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
  // Only as a reference to an attachment, never a URL (ADR 0002): a pasted
  // image can point at a remote URL (tracking, IP leak).
  'image',
] as const;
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

  if (type === 'image') {
    const attrs = isRecord(node.attrs) ? node.attrs : {};
    const id = attachmentIdOf(attrs.src);
    if (!id) {
      counter.dropped++;
      return null;
    }
    const alt = typeof attrs.alt === 'string' ? attrs.alt.trim().slice(0, 200) : '';
    return { type, attrs: alt ? { src: attachmentSrc(id), alt } : { src: attachmentSrc(id) } };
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

// Inline photos (ADR 0002). Stored: { src: 'attachment:<uuid>', alt? }.
// In the editor the src is a displayable data: URI and the reference rides in
// `title`, so undo, cut and paste keep it.

const ATTACHMENT_SRC =
  /^attachment:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export const attachmentSrc = (id: string) => `attachment:${id}`;

/** The attachment id in an `attachment:<uuid>` src, or null for anything else. */
export function attachmentIdOf(src: unknown): string | null {
  if (typeof src !== 'string') return null;
  const match = ATTACHMENT_SRC.exec(src.trim());
  return match?.[1] ? match[1].toLowerCase() : null;
}

/** Copy of `doc` with `fn` applied to every node, depth first. `null` removes the node. */
function mapNodes(doc: RichTextDoc, fn: (node: RichTextNode) => RichTextNode | null): RichTextDoc {
  const walk = (nodes: RichTextNode[]): RichTextNode[] =>
    nodes.flatMap((node) => {
      const mapped = fn(node.content ? { ...node, content: walk(node.content) } : node);
      return mapped ? [mapped] : [];
    });
  return { ...doc, content: walk((doc.content ?? []) as RichTextNode[]) };
}

/** Attachment ids the document's photos point at, in reading order. */
export function imageAttachmentIds(doc: RichTextDoc): string[] {
  const ids: string[] = [];
  mapNodes(doc, (node) => {
    const id = node.type === 'image' ? attachmentIdOf(node.attrs?.src) : null;
    if (id && !ids.includes(id)) ids.push(id);
    return node;
  });
  return ids;
}

/**
 * 2 when the document holds a photo, else 1. Entries without photos stay at 1
 * so app versions from before ADR 0002 can still edit them.
 */
export function contentSchemaVersionOf(doc: RichTextDoc): 1 | 2 {
  return imageAttachmentIds(doc).length > 0 ? 2 : 1;
}

/** The document without the photos that point at `attachmentId` (the file was removed). */
export function withoutImagesOf(doc: RichTextDoc, attachmentId: string): RichTextDoc {
  const id = attachmentId.toLowerCase();
  const out = mapNodes(doc, (node) =>
    node.type === 'image' && attachmentIdOf(node.attrs?.src) === id ? null : node,
  );
  return out.content?.length ? out : { ...out, content: [{ type: 'paragraph' }] };
}

/** Stored → editor: each reference becomes `display(id)` (a data: URI) and moves to `title`. */
export function toEditorDoc(doc: RichTextDoc, display: (id: string) => string): RichTextDoc {
  return mapNodes(doc, (node) => {
    const id = node.type === 'image' ? attachmentIdOf(node.attrs?.src) : null;
    if (!id) return node;
    return { ...node, attrs: { ...node.attrs, src: display(id), title: attachmentSrc(id) } };
  });
}

/**
 * Editor → stored, before sanitizeDoc: the reference in `title` becomes the
 * src again and the data: URI is discarded. An image without a valid
 * reference keeps its src, which sanitizeDoc then drops and counts.
 */
export function fromEditorDoc(input: unknown): unknown {
  if (!isRecord(input) || !Array.isArray(input.content)) return input;
  return mapNodes(input as RichTextDoc, (node) => {
    if (node.type !== 'image' || !isRecord(node.attrs)) return node;
    const id = attachmentIdOf(node.attrs.title);
    return id ? { ...node, attrs: { ...node.attrs, src: attachmentSrc(id) } } : node;
  });
}

/** A piece of preview text with the marks a list row can draw natively. */
export type PreviewRun = {
  text: string;
  bold?: true;
  italic?: true;
  underline?: true;
  strike?: true;
  code?: true;
};
export type PreviewBlock = {
  kind: 'paragraph' | 'heading' | 'listItem' | 'quote';
  runs: PreviewRun[];
};

const PREVIEW_MARKS = ['bold', 'italic', 'underline', 'strike', 'code'] as const;

/**
 * The start of a document as styled runs for list rows, up to `maxChars` of
 * text: no WebView per row. Links, colors and photos are left out.
 */
export function previewBlocksOf(doc: RichTextDoc, maxChars = 280): PreviewBlock[] {
  const blocks: PreviewBlock[] = [];
  let left = maxChars;

  const textBlock = (node: RichTextNode, kind: PreviewBlock['kind']) => {
    const runs: PreviewRun[] = [];
    for (const child of node.content ?? []) {
      if (left <= 0) break;
      if (child.type === 'hardBreak') {
        runs.push({ text: ' ' });
        continue;
      }
      if (child.type !== 'text' || !child.text) continue;
      const run: PreviewRun = { text: child.text.slice(0, left) };
      for (const mark of child.marks ?? []) {
        if ((PREVIEW_MARKS as readonly string[]).includes(mark.type)) {
          run[mark.type as (typeof PREVIEW_MARKS)[number]] = true;
        }
      }
      left -= run.text.length;
      runs.push(run);
    }
    if (runs.some((run) => run.text.trim())) blocks.push({ kind, runs });
  };

  const walk = (node: RichTextNode, kind: PreviewBlock['kind']) => {
    if (left <= 0) return;
    if (node.type === 'paragraph') return textBlock(node, kind);
    if (node.type === 'heading') return textBlock(node, 'heading');
    const inner =
      node.type === 'listItem' || node.type === 'taskItem'
        ? 'listItem'
        : node.type === 'blockquote'
          ? 'quote'
          : kind;
    node.content?.forEach((child) => walk(child, inner));
  };
  (doc.content as RichTextNode[] | undefined)?.forEach((node) => walk(node, 'paragraph'));
  return blocks;
}
