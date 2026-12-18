'use client';

import type { Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { Bold, Italic, Underline } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { glassPanel } from '@/components/glass';

import { toolButton } from './editor-toolbar';

/** B/I/U over a text selection (mobile's selection menu). Cut/copy/paste stay the browser's. */
export function SelectionBubble({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const items = [
    {
      icon: Bold,
      label: t('editor.toolbar.bold'),
      mark: 'bold',
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      icon: Italic,
      label: t('editor.toolbar.italic'),
      mark: 'italic',
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      icon: Underline,
      label: t('editor.toolbar.underline'),
      mark: 'underline',
      run: () => editor.chain().focus().toggleUnderline().run(),
    },
  ];
  return (
    <BubbleMenu
      editor={editor}
      className={`${glassPanel} flex gap-0.5 rounded-full p-1 shadow-lg shadow-text/5`}
    >
      {items.map((item) => (
        <button
          key={item.mark}
          type="button"
          aria-label={item.label}
          aria-pressed={editor.isActive(item.mark)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={item.run}
          className={toolButton(editor.isActive(item.mark))}
        >
          <item.icon size={18} aria-hidden />
        </button>
      ))}
    </BubbleMenu>
  );
}
