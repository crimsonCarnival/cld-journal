import { attachmentIdOf } from '@journal/core';
import Image from '@tiptap/extension-image';

export type InlinePhotoOptions = {
  /** An object URL (blob:) for the attachment's photo, or null if it cannot be shown. */
  resolve: (attachmentId: string) => Promise<string | null>;
  /** Clicking a photo (opens the viewer). */
  onOpen: (attachmentId: string) => void;
  labels: { loading: string; notHere: string; open: string };
};

const defaults: InlinePhotoOptions = {
  resolve: () => Promise.resolve(null),
  onOpen: () => undefined,
  labels: { loading: 'Loading…', notHere: 'Not on this device yet', open: 'Open photo' },
};

/** The attachment a photo node points at: the reference rides in `title` in the editor (ADR 0002). */
export const photoIdOf = (attrs: Record<string, unknown>) =>
  attachmentIdOf(attrs.title) ?? attachmentIdOf(attrs.src);

/**
 * The image node (ADR 0002). Stored as `attachment:<id>`; shown from this
 * browser's local copy through a blob: URL, never from a remote address:
 * an image pasted with an https: src renders as a placeholder and is
 * dropped by sanitizeDoc on save.
 */
export const InlinePhoto = Image.extend<InlinePhotoOptions & Record<string, unknown>>({
  addOptions() {
    return { ...this.parent?.(), ...defaults };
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
    const reference = (node.attrs.title as string | null) ?? (node.attrs.src as string);
    return ['img', { 'data-attachment': reference, ...(alt ? { alt } : {}) }];
  },

  addNodeView() {
    return ({ node }) => {
      const { resolve, onOpen, labels } = this.options;
      const id = photoIdOf(node.attrs);
      const alt = (node.attrs.alt as string | null) ?? '';

      const dom = document.createElement('figure');
      dom.contentEditable = 'false';
      dom.className = 'journal-photo my-4';

      const placeholder = document.createElement('div');
      placeholder.className =
        'flex min-h-40 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border-strong bg-secondary px-4 py-6 text-center font-label text-sm text-muted';
      const label = document.createElement('span');
      label.textContent = id ? labels.loading : labels.notHere;
      placeholder.append(label);
      if (alt) {
        const caption = document.createElement('span');
        caption.className = 'font-body text-xs';
        caption.textContent = alt;
        placeholder.append(caption);
      }
      dom.append(placeholder);

      let destroyed = false;
      if (id) {
        void resolve(id).then((url) => {
          if (destroyed) return;
          if (!url || !url.startsWith('blob:')) {
            label.textContent = labels.notHere;
            return;
          }
          const button = document.createElement('button');
          button.type = 'button';
          button.className =
            'block w-full cursor-zoom-in overflow-hidden rounded-2xl bg-secondary focus-visible:outline-2 focus-visible:outline-accent';
          button.setAttribute('aria-label', alt ? `${labels.open}: ${alt}` : labels.open);
          button.addEventListener('click', () => onOpen(id));
          const img = document.createElement('img');
          img.src = url;
          img.alt = alt;
          img.draggable = false;
          img.className = 'mx-auto max-h-[70vh] w-auto max-w-full object-contain';
          button.append(img);
          placeholder.replaceWith(button);
        });
      }
      return {
        dom,
        destroy: () => {
          destroyed = true;
        },
      };
    };
  },
});
