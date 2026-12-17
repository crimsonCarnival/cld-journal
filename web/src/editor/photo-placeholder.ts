import Image from '@tiptap/extension-image';

/**
 * The image node, shown as a labelled placeholder. Web cannot show
 * attachment files until W3, but it must still keep the node: Tiptap drops
 * nodes its schema lacks, and saving would delete the phone's photos. The
 * node's attrs (the `attachment:<id>` reference, alt) are never touched.
 */
export const PhotoPlaceholder = Image.extend<{ photoLabel: string } & Record<string, unknown>>({
  addOptions() {
    return { ...this.parent?.(), photoLabel: 'Photo' };
  },

  // HTML (copy, drag) carries the reference in a data attribute, never in
  // src: an <img src="attachment:…"> makes the browser try to load it.
  parseHTML() {
    return [
      {
        tag: 'img[data-attachment]',
        getAttrs: (element) => ({
          src: element.getAttribute('data-attachment'),
          title: element.getAttribute('data-attachment'),
          alt: element.getAttribute('alt'),
        }),
      },
      ...(this.parent?.() ?? []),
    ];
  },

  renderHTML({ node }) {
    const alt = node.attrs.alt as string | null;
    return ['img', { 'data-attachment': node.attrs.src as string, ...(alt ? { alt } : {}) }];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('figure');
      dom.contentEditable = 'false';
      dom.className =
        'my-3 flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border-strong bg-secondary px-4 py-6 text-center font-label text-sm text-muted';
      const label = document.createElement('span');
      label.textContent = this.options.photoLabel;
      dom.append(label);
      const alt = node.attrs.alt as string | null;
      if (alt) {
        const caption = document.createElement('figcaption');
        caption.className = 'font-body text-xs';
        caption.textContent = alt;
        dom.append(caption);
      }
      return { dom };
    };
  },
});
