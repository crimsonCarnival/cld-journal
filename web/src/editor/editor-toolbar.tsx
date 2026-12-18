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
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LinkDialog } from '@/components/link-dialog';

type Tool = {
  icon: LucideIcon;
  label: string;
  active: (e: Editor) => boolean;
  run: (e: Editor) => void;
};

/** Sets the link on the selection (or the link around the cursor); '' removes it. */
export function applyLink(editor: Editor, href: string) {
  const chain = editor.chain().focus().extendMarkRange('link');
  if (href === '') chain.unsetLink().run();
  else if (isSafeHref(href)) chain.setLink({ href }).run();
}

export const toolButton = (active: boolean) =>
  `flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
    active ? 'bg-accent text-on-accent' : 'text-text hover:bg-secondary'
  }`;

const Divider = () => <span aria-hidden className="mx-1.5 h-5 w-px shrink-0 bg-glass-edge" />;

/**
 * Mobile's Format bar, grouped: text marks, headings, blocks, link. One row;
 * scrolls sideways when there is no room.
 */
export function EditorToolbar({ editor, className = '' }: { editor: Editor; className?: string }) {
  const { t } = useTranslation();
  const [link, setLink] = useState<{ current: string | null } | null>(null);
  const heading = (level: 1 | 2 | 3, icon: LucideIcon): Tool => ({
    icon,
    label: `${t('editor.toolbar.heading')} ${level}`,
    active: (e) => e.isActive('heading', { level }),
    run: (e) => e.chain().focus().toggleHeading({ level }).run(),
  });
  const groups: Tool[][] = [
    [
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
    ],
    [heading(1, Heading1), heading(2, Heading2), heading(3, Heading3)],
    [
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
    ],
    [
      {
        icon: Link,
        label: t('editor.toolbar.link'),
        active: (e) => e.isActive('link'),
        run: (e) =>
          setLink({ current: (e.getAttributes('link').href as string | undefined) ?? null }),
      },
    ],
  ];
  const tools = groups.flat();
  // Re-render on selection changes so the active states stay current.
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => tools.map((tool) => tool.active(e)),
    equalityFn: (a, b) => b !== null && a.length === b.length && a.every((v, i) => v === b[i]),
  });

  let index = 0;
  return (
    <div
      role="toolbar"
      aria-label={t('editor.bar.format')}
      className={`flex min-w-0 items-center overflow-x-auto [scrollbar-width:none] ${className}`}
    >
      {groups.map((group, g) => (
        <div key={g} className="flex shrink-0 items-center">
          {g > 0 ? <Divider /> : null}
          <div className="flex items-center gap-0.5">
            {group.map((tool) => {
              const i = index++;
              return (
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
                  <tool.icon size={18} aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <LinkDialog
        open={link !== null}
        current={link?.current ?? null}
        onSubmit={(href) => {
          setLink(null);
          applyLink(editor, href);
        }}
        onCancel={() => {
          setLink(null);
          editor.commands.focus();
        }}
      />
    </div>
  );
}
