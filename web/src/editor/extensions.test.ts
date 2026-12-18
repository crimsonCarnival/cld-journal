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
    extensions: journalExtensions({ placeholder: 'Write' }),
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

  it('saves a photo inserted from a new attachment as a reference', () => {
    const e = load({ type: 'doc', content: [{ type: 'paragraph' }] });
    const reference = attachmentSrc('0b6f3a52-8f0e-4c1d-9a0b-2f6d1e8c7a11');
    e.commands.insertContent({
      type: 'image',
      attrs: { src: reference, title: reference, alt: 'IMG_1.jpg' },
    });
    const image = saved(e).content?.find((node) => node.type === 'image');
    expect(image?.attrs).toEqual({ src: reference, alt: 'IMG_1.jpg' });
  });
});

describe('inline photo view', () => {
  const ID = '0b6f3a52-8f0e-4c1d-9a0b-2f6d1e8c7a11';
  const doc = {
    type: 'doc',
    content: [{ type: 'image', attrs: { src: attachmentSrc(ID), alt: 'A beach' } }],
  };

  function mount(resolve: (id: string) => Promise<string | null>) {
    const element = document.createElement('div');
    editor = new Editor({
      element,
      extensions: journalExtensions({ placeholder: 'Write', photos: { resolve } }),
      content: toEditorDoc(sanitizeDoc(doc).doc, attachmentSrc),
    });
    return element;
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('shows the local copy through its blob: URL', async () => {
    const asked: string[] = [];
    const element = mount((id) => {
      asked.push(id);
      return Promise.resolve('blob:http://localhost/1');
    });
    await settle();
    expect(asked).toEqual([ID]);
    expect(element.querySelector('img')?.getAttribute('src')).toBe('blob:http://localhost/1');
  });

  it('never loads anything but a blob: URL', async () => {
    const element = mount(() => Promise.resolve('https://tracker.example/pixel.png'));
    await settle();
    expect(element.querySelector('img')).toBeNull();
  });

  it('shows a placeholder when the photo is not here', async () => {
    const element = mount(() => Promise.resolve(null));
    await settle();
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('figure')?.textContent).toContain('A beach');
  });
});
