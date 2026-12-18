import { isSafeHref } from '@journal/core';
import type { Extensions } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';

import { InlinePhoto, type InlinePhotoOptions } from './inline-photo';

/**
 * Exactly the node and mark types of the shared allowlist
 * (packages/core/src/content.ts), nothing more and nothing less: Tiptap
 * silently drops types it has no extension for, so a missing one would
 * delete content written on the phone the first time web saves the entry.
 * extensions.test.ts checks both directions.
 */
export function journalExtensions(options: {
  placeholder: string;
  photos?: Partial<InlinePhotoOptions>;
}): Extensions {
  return [
    StarterKit.configure({
      codeBlock: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
        // Only http:, https: and mailto:, the same rule sanitizeDoc applies.
        isAllowedUri: (url) => isSafeHref(url),
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    InlinePhoto.configure({ allowBase64: false, ...options.photos }),
    Placeholder.configure({ placeholder: options.placeholder }),
  ];
}
