import { describe, expect, it } from 'vitest';

import { isEmptyDoc, isSafeHref, plainTextOf, sanitizeDoc } from './content';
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
