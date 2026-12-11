import { NOTE_THEMES } from '../constants/themes';
import type { NoteCard } from '../types/board';

function htmlToMarkdown(html: string): string {
  const container = document.createElement('div');
  container.innerHTML = html;

  const lines: string[] = [];

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.classList.contains('checklist-item')) {
      const cb = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const checked = cb?.hasAttribute('checked') || cb?.checked ? 'x' : ' ';
      const text = Array.from(el.childNodes)
        .filter((n) => (n as HTMLElement).tagName?.toLowerCase() !== 'input')
        .map(walk)
        .join('')
        .trim();
      return `- [${checked}] ${text}\n`;
    }

    if (el.classList.contains('callout-box')) {
      const inner = Array.from(el.childNodes).map(walk).join('').trim();
      return `> ${inner.replace(/\n/g, '\n> ')}\n\n`;
    }

    const inner = Array.from(el.childNodes).map(walk).join('');

    switch (tag) {
      case 'h1':
        return `# ${inner.trim()}\n\n`;
      case 'h2':
        return `## ${inner.trim()}\n\n`;
      case 'h3':
        return `### ${inner.trim()}\n\n`;
      case 'p':
      case 'div':
        return inner.trim() ? `${inner.trim()}\n\n` : '';
      case 'br':
        return '\n';
      case 'strong':
      case 'b':
        return `**${inner}**`;
      case 'em':
      case 'i':
        return `*${inner}*`;
      case 'u':
        return `<u>${inner}</u>`;
      case 's':
      case 'strike':
      case 'del':
        return `~~${inner}~~`;
      case 'code':
      case 'span':
        if (el.classList.contains('code-inline')) {
          return `\`${inner}\``;
        }
        return inner;
      case 'pre':
        return `\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
      case 'ul':
        return `${inner}\n`;
      case 'ol': {
        let idx = 1;
        const items = Array.from(el.children)
          .map((li) => `${idx++}. ${walk(li).replace(/^- /, '').trim()}`)
          .join('\n');
        return `${items}\n\n`;
      }
      case 'li':
        return `- ${inner.trim()}\n`;
      default:
        return inner;
    }
  }

  for (const child of Array.from(container.childNodes)) {
    lines.push(walk(child));
  }

  return lines
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function notesToMarkdown(boardName: string, notes: NoteCard[]): string {
  if (notes.length === 0) {
    return `# ${boardName}\n\n_(No notes on this board yet)_`;
  }

  const sorted = [...notes].sort((a, b) => a.y - b.y || a.x - b.x);
  const sections = sorted.map((note) => {
    const themeInfo = NOTE_THEMES[note.theme];
    const body = htmlToMarkdown(note.contentHtml);
    return `## ${note.title || 'Untitled Note'} [${themeInfo.label}]\n\n${body}`;
  });

  return `# ${boardName}\n\n${sections.join('\n\n---\n\n')}`;
}
