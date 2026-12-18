// @vitest-environment jsdom
import { attachmentSrc, fromEditorDoc, sanitizeDoc, toEditorDoc } from '@journal/core';
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';

import { journalExtensions } from './extensions';
import fixture from './fixtures/all-allowlisted.json';

const NODES = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'taskList',
  'taskItem',
  'image',
  'text',
  'hardBreak',
];
const MARKS = ['bold', 'italic', 'underline', 'strike', 'link', 'code', 'highlight', 'textStyle'];

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

/** Loads a stored doc the way the entry editor does. */
function load(stored: unknown) {
  editor = new Editor({
    extensions: journalExtensions({ placeholder: 'Write', photoLabel: 'Photo' }),
    content: toEditorDoc(sanitizeDoc(stored).doc, attachmentSrc),
  });
  return editor;
}

/** Saves the way the entry editor does. */
const saved = (e: Editor) => sanitizeDoc(fromEditorDoc(e.getJSON())).doc;

describe('journalExtensions', () => {
  it('round-trips every allowlisted node and mark', () => {
    const expected = sanitizeDoc(fixture).doc;
    // Guard the fixture itself: sanitizing must not have dropped anything.
    expect(sanitizeDoc(fixture).dropped).toBe(0);
    expect(saved(load(fixture))).toEqual(expected);
  });

  it('drops a javascript: link', () => {
    const e = load({ type: 'doc', content: [{ type: 'paragraph' }] });
    e.commands.setContent({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'click',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
          ],
        },
      ],
    });
    expect(JSON.stringify(saved(e))).not.toContain('"link"');
  });

  it('keeps image attrs when text around it is edited', () => {
    const e = load(fixture);
    e.commands.insertContentAt(1, 'New ');
    const image = saved(e).content?.find((node) => node.type === 'image');
    expect(image?.attrs).toEqual({
      src: 'attachment:0b6f3a52-8f0e-4c1d-9a0b-2f6d1e8c7a11',
      alt: 'A beach',
    });
  });

  it('never puts an attachment reference in an image src when rendering HTML', () => {
    // HTML is what copy and drag produce; an <img src="attachment:…"> would
    // make the browser try (and CSP refuse) to load it.
    const html = load(fixture).getHTML();
    expect(html).not.toMatch(/src="attachment:/);
  });

  it('keeps a photo copied within the editor', () => {
    const e = load(fixture);
    e.commands.setContent(e.getHTML());
    const image = saved(e).content?.find((node) => node.type === 'image');
    expect(image?.attrs).toEqual({
      src: 'attachment:0b6f3a52-8f0e-4c1d-9a0b-2f6d1e8c7a11',
      alt: 'A beach',
    });
  });

  it('schema has no node or mark outside the allowlist', () => {
    const e = load(fixture);
    expect(
      Object.keys(e.schema.nodes)
        .filter((n) => n !== 'doc')
        .sort(),
    ).toEqual([...NODES].sort());
    expect(Object.keys(e.schema.marks).sort()).toEqual([...MARKS].sort());
  });
});
