import { describe, expect, it } from 'vitest';

import {
  contentSchemaVersionOf,
  fromEditorDoc,
  imageAttachmentIds,
  isEmptyDoc,
  isSafeHref,
  plainTextOf,
  previewBlocksOf,
  sanitizeDoc,
  toEditorDoc,
  withoutImagesOf,
} from './content';
import { EMPTY_DOC } from './entry';

const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const t = (text: string, marks?: unknown[]) =>
  marks ? { type: 'text', text, marks } : { type: 'text', text };

describe('sanitizeDoc', () => {
  it('keeps every supported node and mark unchanged (round trip)', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [t('Día uno')] },
        p(
          t('bold', [{ type: 'bold' }]),
          t(' and '),
          t('all', [{ type: 'italic' }, { type: 'underline' }, { type: 'strike' }]),
          { type: 'hardBreak' },
          t('link', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
        ),
        {
          type: 'bulletList',
          content: [{ type: 'listItem', content: [p(t('one'))] }],
        },
        {
          type: 'orderedList',
          attrs: { start: 3 },
          content: [{ type: 'listItem', content: [p(t('three'))] }],
        },
        { type: 'blockquote', content: [p(t('quote'))] },
        { type: 'horizontalRule' },
      ],
    };
    expect(sanitizeDoc(doc)).toEqual({ doc, dropped: 0 });
  });

  it('drops unknown nodes and marks and counts them', () => {
    const { doc, dropped } = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'codeBlock', content: [t('x')] },
        p(t('keep', [{ type: 'subscript' }, { type: 'bold' }])),
      ],
    });
    expect(doc).toEqual({ type: 'doc', content: [p(t('keep', [{ type: 'bold' }]))] });
    expect(dropped).toBe(2);
  });

  it('strips unsafe links but keeps their text', () => {
    const { doc, dropped } = sanitizeDoc({
      type: 'doc',
      content: [p(t('click', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]))],
    });
    expect(doc.content).toEqual([p(t('click'))]);
    expect(dropped).toBe(1);
  });

  it('drops unknown attributes, keeping only validated ones', () => {
    const { doc } = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 9, onclick: 'x' }, content: [t('h')] },
        { type: 'paragraph', attrs: { style: 'x' }, content: [t('p')] },
      ],
    });
    expect(doc.content).toEqual([
      { type: 'heading', attrs: { level: 1 }, content: [t('h')] },
      p(t('p')),
    ]);
  });

  it('returns an empty document for garbage input', () => {
    expect(sanitizeDoc('<script>').doc).toEqual(EMPTY_DOC);
    expect(sanitizeDoc(null).dropped).toBe(1);
  });
});

describe('editor extras (TenTap prebuilt bundle)', () => {
  it('keeps code, highlight, text color and task lists with safe attributes', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'taskList',
          content: [{ type: 'taskItem', attrs: { checked: true }, content: [p(t('done'))] }],
        },
        p(
          t('x', [{ type: 'code' }]),
          t('y', [{ type: 'highlight', attrs: { color: '#FDE68A' } }]),
          t('z', [{ type: 'textStyle', attrs: { color: 'rgb(1, 2, 3)' } }]),
        ),
      ],
    };
    expect(sanitizeDoc(doc)).toEqual({ doc, dropped: 0 });
  });

  it('drops unsafe colors and images (remote content)', () => {
    const { doc, dropped } = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'https://tracker.example/pixel.gif' } },
        p(
          t('a', [{ type: 'highlight', attrs: { color: 'url(https://x)' } }]),
          t('b', [{ type: 'textStyle', attrs: { color: 'expression(x)' } }]),
        ),
      ],
    });
    expect(doc.content).toEqual([p(t('a', [{ type: 'highlight' }]), t('b'))]);
    expect(dropped).toBe(1); // the image; a colorless style carries nothing
  });
});

describe('isSafeHref', () => {
  it('allows web and mail links only', () => {
    expect(isSafeHref('https://a.b')).toBe(true);
    expect(isSafeHref(' MAILTO:a@b.c')).toBe(true);
    expect(isSafeHref('data:text/html,x')).toBe(false);
    expect(isSafeHref('file:///etc/passwd')).toBe(false);
    expect(isSafeHref(42)).toBe(false);
  });
});

describe('plainTextOf', () => {
  it('separates blocks and line breaks with newlines and ignores marks', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [t('Title')] },
        p(t('a', [{ type: 'bold' }]), t('b'), { type: 'hardBreak' }, t('c')),
        { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('item'))] }] },
      ],
    };
    expect(plainTextOf(doc)).toBe('Title\nab\nc\nitem');
  });

  it('treats a document without text as empty', () => {
    expect(isEmptyDoc(EMPTY_DOC)).toBe(true);
    expect(isEmptyDoc({ type: 'doc', content: [p(t('  x '))] })).toBe(false);
  });
});

const ID = '0b9e5f3c-6a1d-4c2e-9f7a-1b2c3d4e5f60';
const img = (attrs: Record<string, unknown>) => ({ type: 'image', attrs });

describe('inline photos (ADR 0002)', () => {
  it('keeps an image that references an attachment, with a trimmed alt', () => {
    const { doc, dropped } = sanitizeDoc({
      type: 'doc',
      content: [img({ src: `attachment:${ID}`, alt: ' bridge.jpg ', title: 'x', width: 9 })],
    });
    expect(dropped).toBe(0);
    expect(doc.content).toEqual([img({ src: `attachment:${ID}`, alt: 'bridge.jpg' })]);
  });

  it.each([
    'https://tracker.example/p.gif',
    'data:image/png;base64,AAAA',
    'file:///etc/x',
    'attachment:nope',
  ])('drops an image whose src is %s', (src) => {
    const { doc, dropped } = sanitizeDoc({ type: 'doc', content: [img({ src }), p(t('a'))] });
    expect(dropped).toBe(1);
    expect(doc.content).toEqual([p(t('a'))]);
  });

  it('maps to the editor form and back without losing the reference', () => {
    const stored = {
      type: 'doc' as const,
      content: [p(t('a')), img({ src: `attachment:${ID}`, alt: 'b' })],
    };
    const editor = toEditorDoc(stored, (id) => `data:image/jpeg;base64,${id.length}`);
    expect(editor.content?.[1]).toEqual(
      img({ src: 'data:image/jpeg;base64,36', alt: 'b', title: `attachment:${ID}` }),
    );
    // The editor sends the data: URI back; the title restores the reference.
    expect(sanitizeDoc(fromEditorDoc(editor)).doc).toEqual(stored);
  });

  it('drops an edited image that lost its reference', () => {
    const edited = { type: 'doc', content: [img({ src: 'data:image/png;base64,AAAA' })] };
    expect(sanitizeDoc(fromEditorDoc(edited)).dropped).toBe(1);
  });

  it('lists references, removes them by attachment, and sets the schema version', () => {
    const doc = sanitizeDoc({
      type: 'doc',
      content: [{ type: 'blockquote', content: [img({ src: `attachment:${ID}` })] }, p(t('a'))],
    }).doc;
    expect(imageAttachmentIds(doc)).toEqual([ID]);
    expect(contentSchemaVersionOf(doc)).toBe(2);
    const without = withoutImagesOf(doc, ID);
    expect(imageAttachmentIds(without)).toEqual([]);
    expect(contentSchemaVersionOf(without)).toBe(1);
    expect(contentSchemaVersionOf(EMPTY_DOC)).toBe(1);
  });

  it('adds no text for search', () => {
    const doc = {
      type: 'doc' as const,
      content: [p(t('a')), img({ src: `attachment:${ID}`, alt: 'b' })],
    };
    expect(plainTextOf(doc)).toBe('a');
  });
});

describe('previewBlocksOf', () => {
  const text = (value: string, ...marks: string[]) => ({
    type: 'text',
    text: value,
    ...(marks.length && { marks: marks.map((type) => ({ type })) }),
  });

  it('keeps drawable marks per run and tags block kinds', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [text('Day')] },
        {
          type: 'paragraph',
          content: [text('a '), text('b', 'bold', 'link'), text('c', 'italic')],
        },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [text('item')] }] },
          ],
        },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [text('q', 'underline')] }] },
        { type: 'image', attrs: { src: 'attachment:x' } },
        { type: 'paragraph' },
      ],
    };
    expect(previewBlocksOf(doc)).toEqual([
      { kind: 'heading', runs: [{ text: 'Day' }] },
      {
        kind: 'paragraph',
        runs: [{ text: 'a ' }, { text: 'b', bold: true }, { text: 'c', italic: true }],
      },
      { kind: 'listItem', runs: [{ text: 'item' }] },
      { kind: 'quote', runs: [{ text: 'q', underline: true }] },
    ]);
  });

  it('stops after maxChars', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'paragraph', content: [text('abcdef')] },
        { type: 'paragraph', content: [text('never')] },
      ],
    };
    expect(previewBlocksOf(doc, 4)).toEqual([{ kind: 'paragraph', runs: [{ text: 'abcd' }] }]);
  });
});
