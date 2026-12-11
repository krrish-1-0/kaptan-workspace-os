import { jsPDF } from 'jspdf';
import { BOARD_THEMES, NOTE_THEMES } from '../constants/themes';
import type { Board, NoteCard } from '../types/board';
import { drawElement, getContentBounds } from './drawingEngine';

function adjustColorForPrintLight(hex: string): string {
  const clean = hex.trim().toLowerCase();
  if (clean === '#ffffff' || clean === '#fff' || clean === '#f0fdf4' || clean === '#f8fafc') {
    return '#18181B';
  }
  if (clean === '#fde047') return '#CA8A04';
  if (clean === '#00f0ff') return '#0891B2';
  if (clean === '#00e676') return '#059669';
  return hex;
}

interface TextSegment {
  text: string;
  bold: boolean;
  isHeading: number;
  isBullet: boolean;
  isCheck?: boolean;
  checked?: boolean;
}

function parseNoteHtmlToLines(html: string): TextSegment[] {
  const div = document.createElement('div');
  div.innerHTML = html;
  const out: TextSegment[] = [];

  const pushBlock = (
    text: string,
    opts: Partial<Omit<TextSegment, 'text'>> = {}
  ) => {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;
    out.push({
      text: trimmed,
      bold: opts.bold ?? false,
      isHeading: opts.isHeading ?? 0,
      isBullet: opts.isBullet ?? false,
      isCheck: opts.isCheck,
      checked: opts.checked,
    });
  };

  for (const child of Array.from(div.children)) {
    const tag = child.tagName.toLowerCase();
    if (child.classList.contains('checklist-item')) {
      const cb = child.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const checked = Boolean(cb?.hasAttribute('checked') || cb?.checked);
      pushBlock(child.textContent ?? '', { isCheck: true, checked });
    } else if (tag === 'h1') {
      pushBlock(child.textContent ?? '', { bold: true, isHeading: 1 });
    } else if (tag === 'h2') {
      pushBlock(child.textContent ?? '', { bold: true, isHeading: 2 });
    } else if (tag === 'h3') {
      pushBlock(child.textContent ?? '', { bold: true, isHeading: 3 });
    } else if (tag === 'ul' || tag === 'ol') {
      let idx = 1;
      for (const li of Array.from(child.children)) {
        const prefix = tag === 'ol' ? `${idx++}. ` : '• ';
        pushBlock(prefix + (li.textContent ?? ''), { isBullet: true });
      }
    } else {
      pushBlock(child.textContent ?? '');
    }
  }

  if (out.length === 0 && div.textContent?.trim()) {
    pushBlock(div.textContent);
  }
  return out;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawNoteCardToCanvas(
  ctx: CanvasRenderingContext2D,
  note: NoteCard,
  forceLight: boolean
): void {
  const theme = NOTE_THEMES[note.theme];
  const { x, y, width, height } = note;

  ctx.save();
  // Card background
  ctx.fillStyle = forceLight ? theme.lightBg : theme.darkBg;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 16);
  ctx.fill();
  ctx.stroke();

  // Header band
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, 36, [16, 16, 0, 0]);
  ctx.clip();
  ctx.fillStyle = forceLight ? theme.headerBgLight : theme.headerBgDark;
  ctx.fillRect(x, y, width, 36);
  ctx.restore();

  // Title
  ctx.fillStyle = forceLight ? '#18181B' : '#FFFFFF';
  ctx.font = '600 13px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(note.title || 'Untitled Note', x + 14, y + 18, width - 28);

  // Body lines clipped inside card
  ctx.beginPath();
  ctx.rect(x + 12, y + 42, width - 24, height - 52);
  ctx.clip();

  const segments = parseNoteHtmlToLines(note.contentHtml);
  let cy = y + 52;
  const maxW = width - 28;

  for (const seg of segments) {
    const fontSize = seg.isHeading === 1 ? 18 : seg.isHeading === 2 ? 15 : seg.isHeading === 3 ? 14 : 13;
    const weight = seg.bold || seg.isHeading ? '700' : '400';
    ctx.font = `${weight} ${fontSize}px Inter, sans-serif`;
    ctx.fillStyle = forceLight ? '#27272A' : '#E4E4E7';
    ctx.textBaseline = 'top';

    const prefix = seg.isCheck ? (seg.checked ? '☑ ' : '☐ ') : '';
    const wrapped = wrapText(ctx, prefix + seg.text, maxW);
    for (const line of wrapped) {
      if (cy > y + height - 14) break;
      ctx.fillText(line, x + 14, cy);
      cy += fontSize * 1.42;
    }
    cy += 4;
  }

  ctx.restore();
}

export function renderBoardToOffscreenCanvas(
  board: Board,
  options: { forceLight?: boolean; scale?: number; padding?: number } = {}
): HTMLCanvasElement {
  const { forceLight = false, scale = 2, padding = 64 } = options;
  const bounds = getContentBounds(board.elements, board.notes) ?? {
    x: 0,
    y: 0,
    w: 1200,
    h: 800,
  };

  const totalW = Math.max(400, Math.ceil(bounds.w + padding * 2));
  const totalH = Math.max(300, Math.ceil(bounds.h + padding * 2));

  const canvas = document.createElement('canvas');
  canvas.width = totalW * scale;
  canvas.height = totalH * scale;
  const ctx = canvas.getContext('2d')!;

  ctx.scale(scale, scale);

  // Background
  const theme = BOARD_THEMES[board.theme];
  ctx.fillStyle = forceLight ? '#FFFFFF' : theme.bg;
  ctx.fillRect(0, 0, totalW, totalH);

  ctx.translate(-bounds.x + padding, -bounds.y + padding);

  // Interleave elements & notes by zIndex so layering matches workspace
  type RenderItem =
    | { kind: 'el'; z: number; el: Board['elements'][number] }
    | { kind: 'note'; z: number; note: Board['notes'][number] };

  const items: RenderItem[] = [
    ...board.elements.map((el) => ({ kind: 'el' as const, z: el.zIndex, el })),
    ...board.notes.map((note) => ({ kind: 'note' as const, z: note.zIndex, note })),
  ].sort((a, b) => a.z - b.z);

  const isLightTheme = forceLight || theme.isLight;

  for (const item of items) {
    if (item.kind === 'el') {
      const override = forceLight ? adjustColorForPrintLight(item.el.color) : undefined;
      drawElement(ctx, item.el, override);
    } else {
      drawNoteCardToCanvas(ctx, item.note, isLightTheme);
    }
  }

  return canvas;
}

export async function copyBoardAsImage(board: Board): Promise<void> {
  const canvas = renderBoardToOffscreenCanvas(board, { forceLight: false, scale: 2 });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to generate PNG');

  if (navigator.clipboard && 'write' in navigator.clipboard) {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  } else {
    throw new Error('Clipboard image API not supported in this browser context');
  }
}

export function downloadBoardAsPNG(board: Board, forceLight = false): void {
  const canvas = renderBoardToOffscreenCanvas(board, { forceLight, scale: 2 });
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${board.name.replace(/[^a-z0-9-_]/gi, '_')}.png`;
  a.click();
}

export function exportBoardAsPDF(board: Board, mode: 'dark' | 'light'): void {
  const forceLight = mode === 'light';
  const canvas = renderBoardToOffscreenCanvas(board, { forceLight, scale: 2 });
  const imgData = canvas.toDataURL('image/png');

  const width = canvas.width / 2;
  const height = canvas.height / 2;
  const orientation = width >= height ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'px',
    format: [width, height],
    hotfixes: ['px_scaling'],
  });

  pdf.addImage(imgData, 'PNG', 0, 0, width, height);
  pdf.save(`${board.name.replace(/[^a-z0-9-_]/gi, '_')}-${mode}.pdf`);
}
