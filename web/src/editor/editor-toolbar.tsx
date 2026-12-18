'use client';

import { isSafeHref } from '@journal/core';
import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Strikethrough,
  Underline,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

type Tool = {
  icon: LucideIcon;
  label: string;
  active: (e: Editor) => boolean;
  run: (e: Editor) => void;
};

/** Asks for a link address; an empty answer removes the link. Unsafe addresses are ignored. */
export function promptLink(editor: Editor, message: string) {
  const current = editor.getAttributes('link').href as string | undefined;
  const href = window.prompt(message, current ?? 'https://')?.trim();
  if (href === undefined) return;
  const chain = editor.chain().focus().extendMarkRange('link');
  if (href === '' || href === 'https://') chain.unsetLink().run();
  else if (isSafeHref(href)) chain.setLink({ href }).run();
}

export const toolButton = (active: boolean) =>
  `flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl ${
    active ? 'bg-accent text-on-accent' : 'text-text hover:bg-secondary'
  }`;

/** Mobile's Format bar: marks, headings, lists, quote and link. */
export function EditorToolbar({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const heading = (level: 1 | 2 | 3, icon: LucideIcon): Tool => ({
    icon,
    label: `${t('editor.toolbar.heading')} ${level}`,
    active: (e) => e.isActive('heading', { level }),
    run: (e) => e.chain().focus().toggleHeading({ level }).run(),
  });
  const tools: Tool[] = [
    {
      icon: Bold,
      label: t('editor.toolbar.bold'),
      active: (e) => e.isActive('bold'),
      run: (e) => e.chain().focus().toggleBold().run(),
    },
    {
      icon: Italic,
      label: t('editor.toolbar.italic'),
      active: (e) => e.isActive('italic'),
      run: (e) => e.chain().focus().toggleItalic().run(),
    },
    {
      icon: Underline,
      label: t('editor.toolbar.underline'),
      active: (e) => e.isActive('underline'),
      run: (e) => e.chain().focus().toggleUnderline().run(),
    },
    {
      icon: Strikethrough,
      label: t('editor.toolbar.strike'),
      active: (e) => e.isActive('strike'),
      run: (e) => e.chain().focus().toggleStrike().run(),
    },
    heading(1, Heading1),
    heading(2, Heading2),
    heading(3, Heading3),
    {
      icon: List,
      label: t('editor.toolbar.bulletList'),
      active: (e) => e.isActive('bulletList'),
      run: (e) => e.chain().focus().toggleBulletList().run(),
    },
    {
      icon: ListOrdered,
      label: t('editor.toolbar.orderedList'),
      active: (e) => e.isActive('orderedList'),
      run: (e) => e.chain().focus().toggleOrderedList().run(),
    },
    {
      icon: ListChecks,
      label: t('editor.toolbar.taskList'),
      active: (e) => e.isActive('taskList'),
      run: (e) => e.chain().focus().toggleTaskList().run(),
    },
    {
      icon: Quote,
      label: t('editor.toolbar.quote'),
      active: (e) => e.isActive('blockquote'),
      run: (e) => e.chain().focus().toggleBlockquote().run(),
    },
    {
      icon: Link,
      label: t('editor.toolbar.link'),
      active: (e) => e.isActive('link'),
      run: (e) => promptLink(e, t('web.linkPrompt')),
    },
  ];
  // Re-render on selection changes so the active states stay current.
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => tools.map((tool) => tool.active(e)),
    equalityFn: (a, b) => b !== null && a.length === b.length && a.every((v, i) => v === b[i]),
  });

  return (
    <div
      role="toolbar"
      aria-label={t('editor.bar.format')}
      className="flex gap-1 overflow-x-auto px-2 py-1"
    >
      {tools.map((tool, i) => (
        <button
          key={tool.label}
          type="button"
          title={tool.label}
          aria-label={tool.label}
          aria-pressed={active[i]}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => tool.run(editor)}
          className={toolButton(active[i] ?? false)}
        >
          <tool.icon size={20} aria-hidden />
        </button>
      ))}
    </div>
  );
}
