import type { RichTextDoc } from './entry';

// Journal export (spec §25): a structured JSON file that keeps everything
// needed to restore, and a Markdown file for reading anywhere. Attachment
// bytes are not included, only their metadata. Restoring from an export is not
// implemented; nothing here should be described as a backup.

export const EXPORT_FORMAT = 'journal-export';
export const EXPORT_FORMAT_VERSION = 1;

export type ExportEntry = {
  id: string;
  title: string | null;
  contentJson: RichTextDoc;
  contentText: string;
  journalAt: string;
  entryTimezone: string;
  entryDate: string;
  mood: number | null;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  /** Set for entries in the trash. */
  deletedAt: string | null;
  tags: string[];
  emotions: string[];
  attachments: {
    id: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }[];
};

export type JournalExport = {
  format: typeof EXPORT_FORMAT;
  formatVersion: typeof EXPORT_FORMAT_VERSION;
  exportedAt: string;
  entries: ExportEntry[];
};

export function buildExport(entries: ExportEntry[], exportedAt: string): JournalExport {
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt,
    entries: [...entries].sort((a, b) => a.journalAt.localeCompare(b.journalAt)),
  };
}

type Node = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: Node[];
};

const escapeText = (text: string) => text.replace(/([\\`*_[\]<>])/g, '\\$1');

function inline(nodes: Node[] = []): string {
  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') return '  \n';
      if (node.type !== 'text' || !node.text) return '';
      const marks = new Set((node.marks ?? []).map((m) => m.type));
      if (marks.has('code')) return '`' + node.text.replace(/`/g, 'ˋ') + '`';
      let text = escapeText(node.text);
      if (marks.has('bold')) text = `**${text}**`;
      if (marks.has('italic')) text = `*${text}*`;
      if (marks.has('strike')) text = `~~${text}~~`;
      const link = node.marks?.find((m) => m.type === 'link');
      if (link && typeof link.attrs?.href === 'string') text = `[${text}](${link.attrs.href})`;
      return text;
    })
    .join('');
}

const indent = (text: string, prefix: string) =>
  text
    .split('\n')
    .map((line) => (line ? prefix + line : line))
    .join('\n');

function block(node: Node, photoLabel: string): string {
  const children = node.content ?? [];
  switch (node.type) {
    case 'paragraph':
      return inline(children);
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6);
      return '#'.repeat(level) + ' ' + inline(children);
    }
    case 'blockquote':
      return indent(blocks(children, photoLabel), '> ');
    case 'horizontalRule':
      return '---';
    case 'image': {
      const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt : '';
      return escapeText(`[${photoLabel}${alt ? ': ' + alt : ''}]`);
    }
    case 'bulletList':
    case 'orderedList':
    case 'taskList': {
      const start = Number(node.attrs?.start) || 1;
      return children
        .map((item, i) => {
          const marker =
            node.type === 'orderedList'
              ? `${start + i}. `
              : node.type === 'taskList'
                ? item.attrs?.checked === true
                  ? '- [x] '
                  : '- [ ] '
                : '- ';
          const body = blocks(item.content ?? [], photoLabel);
          const [first = '', ...rest] = body.split('\n');
          const pad = ' '.repeat(marker.length);
          return marker + first + (rest.length ? '\n' + indent(rest.join('\n'), pad) : '');
        })
        .join('\n');
    }
    default:
      return blocks(children, photoLabel);
  }
}

const blocks = (nodes: Node[], photoLabel: string) =>
  nodes
    .map((node) => block(node, photoLabel))
    .filter((text) => text.length > 0)
    .join('\n\n');

/** Rich text as CommonMark (plus GFM task lists and strikethrough). */
export function docToMarkdown(doc: RichTextDoc, photoLabel = 'Photo'): string {
  return blocks(((doc as Node).content ?? []) as Node[], photoLabel);
}

export type MarkdownLabels = {
  untitled: string;
  mood: string;
  moodName: (mood: number) => string;
  emotions: string;
  tags: string;
  files: string;
  /** Stands in for a photo inside the text: "[Photo: bridge.jpg]". */
  photo: string;
  inTrash: string;
  formatDate: (entry: ExportEntry) => string;
};

/** One readable document, oldest entry first. */
export function exportMarkdown(data: JournalExport, labels: MarkdownLabels): string {
  return data.entries
    .map((entry) => {
      const lines = [
        `# ${escapeText(entry.title ?? labels.untitled)}`,
        '',
        `*${labels.formatDate(entry)}*`,
      ];
      const meta: string[] = [];
      if (entry.deletedAt) meta.push(labels.inTrash);
      if (entry.mood !== null) meta.push(`${labels.mood}: ${labels.moodName(entry.mood)}`);
      if (entry.emotions.length) meta.push(`${labels.emotions}: ${entry.emotions.join(', ')}`);
      if (entry.tags.length)
        meta.push(`${labels.tags}: ${entry.tags.map((t) => '#' + t).join(' ')}`);
      if (entry.attachments.length) {
        meta.push(
          `${labels.files}: ${entry.attachments.map((a) => a.originalFilename).join(', ')}`,
        );
      }
      if (meta.length) lines.push('', ...meta.map((m) => `- ${escapeText(m)}`));
      const body = docToMarkdown(entry.contentJson, labels.photo);
      if (body) lines.push('', body);
      return lines.join('\n');
    })
    .join('\n\n---\n\n')
    .concat('\n');
}
