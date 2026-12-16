import { describe, expect, it } from 'vitest';

import type { RichTextDoc } from './entry';
import { buildExport, docToMarkdown, exportMarkdown, type ExportEntry } from './export';

const doc = (...content: unknown[]) => ({ type: 'doc', content }) as RichTextDoc;
const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const text = (t: string, ...marks: string[]) => ({
  type: 'text',
  text: t,
  ...(marks.length && { marks: marks.map((type) => ({ type })) }),
});

describe('docToMarkdown', () => {
  it('stands in for a photo with its label and name', () => {
    const photo = (alt?: string) => ({
      type: 'image',
      attrs: { src: 'attachment:0b9e5f3c-6a1d-4c2e-9f7a-1b2c3d4e5f60', ...(alt && { alt }) },
    });
    expect(docToMarkdown(doc(photo('bridge.jpg'), photo()), 'Foto')).toBe(
      '\\[Foto: bridge.jpg\\]\n\n\\[Foto\\]',
    );
  });

  it('converts blocks and marks', () => {
    const md = docToMarkdown(
      doc(
        { type: 'heading', attrs: { level: 2 }, content: [text('Day')] },
        p(text('Hello '), text('bold', 'bold'), text(' and '), text('it', 'italic')),
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [p(text('one'))] },
            { type: 'listItem', content: [p(text('two')), p(text('more'))] },
          ],
        },
        {
          type: 'taskList',
          content: [{ type: 'taskItem', attrs: { checked: true }, content: [p(text('done'))] }],
        },
        { type: 'blockquote', content: [p(text('quoted'))] },
        p({
          type: 'text',
          text: 'site',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
        }),
        { type: 'horizontalRule' },
        p(text('a*b_c')),
      ),
    );
    expect(md).toBe(
      [
        '## Day',
        'Hello **bold** and *it*',
        '- one\n- two\n\n  more',
        '- [x] done',
        '> quoted',
        '[site](https://example.com)',
        '---',
        'a\\*b\\_c',
      ].join('\n\n'),
    );
  });

  it('numbers ordered lists from their start', () => {
    const md = docToMarkdown(
      doc({
        type: 'orderedList',
        attrs: { start: 3 },
        content: [{ type: 'listItem', content: [p(text('c'))] }],
      }),
    );
    expect(md).toBe('3. c');
  });
});

const entry = (over: Partial<ExportEntry>): ExportEntry => ({
  id: 'e1',
  title: 'Trip',
  contentJson: doc(p(text('We went'))),
  contentText: 'We went',
  journalAt: '2026-12-02T10:00:00Z',
  entryTimezone: 'UTC',
  entryDate: '2026-12-02',
  mood: 4,
  isFavorite: false,
  createdAt: 'c',
  updatedAt: 'u',
  deletedAt: null,
  tags: ['travel'],
  emotions: ['joy'],
  attachments: [],
  ...over,
});

describe('exports', () => {
  it('keeps a format marker and sorts entries by date', () => {
    const data = buildExport(
      [entry({ id: 'late', journalAt: '2026-12-09T00:00:00Z' }), entry({ id: 'early' })],
      'now',
    );
    expect(data).toMatchObject({ format: 'journal-export', formatVersion: 1, exportedAt: 'now' });
    expect(data.entries.map((e) => e.id)).toEqual(['early', 'late']);
  });

  it('renders readable Markdown with metadata', () => {
    const md = exportMarkdown(
      buildExport([entry({}), entry({ title: null, mood: null, tags: [] })], 'x'),
      {
        untitled: 'Untitled',
        mood: 'Mood',
        moodName: () => 'Good',
        emotions: 'Emotions',
        tags: 'Tags',
        files: 'Files',
        photo: 'Photo',
        inTrash: 'In the trash',
        formatDate: (e) => e.entryDate,
      },
    );
    expect(md).toContain(
      '# Trip\n\n*2026-12-02*\n\n- Mood: Good\n- Emotions: joy\n- Tags: #travel\n\nWe went',
    );
    expect(md).toContain('\n\n---\n\n# Untitled');
  });
});
