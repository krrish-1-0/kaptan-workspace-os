import { BOARD_THEMES } from '../constants/themes';
import type {
  Camera,
  DrawingElement,
  GridStyle,
  LaserTrailPoint,
  NoteCard,
  SelectionState,
  StrokePoint,
  ThemeId,
} from '../types/board';

// Deterministic hash for steady chalk grain (no frame-to-frame flicker)
function hash2d(a: number, b: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function drawBoardBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera,
  themeId: ThemeId,
  gridStyle: GridStyle
): void {
  const theme = BOARD_THEMES[themeId];
  ctx.save();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);

  if (gridStyle === 'solid') {
    ctx.restore();
    return;
  }

  const zoom = camera.zoom;
  const worldLeft = -camera.x / zoom;
  const worldTop = -camera.y / zoom;
  const worldRight = worldLeft + width / zoom;
  const worldBottom = worldTop + height / zoom;

  if (gridStyle === 'dots') {
    let step = 32;
    if (zoom < 0.35) step = 128;
    else if (zoom < 0.7) step = 64;

    const startX = Math.floor(worldLeft / step) * step;
    const startY = Math.floor(worldTop / step) * step;
    const radius = Math.max(0.8, Math.min(1.8, 1.3 * zoom));

    ctx.fillStyle = theme.gridDot;
    ctx.beginPath();
    for (let x = startX; x <= worldRight; x += step) {
      const sx = x * zoom + camera.x;
      for (let y = startY; y <= worldBottom; y += step) {
        const sy = y * zoom + camera.y;
        ctx.moveTo(sx + radius, sy);
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  } else if (gridStyle === 'graph') {
    let step = 28;
    if (zoom < 0.35) step = 112;
    else if (zoom < 0.7) step = 56;
    const majorEvery = 5;

    const startX = Math.floor(worldLeft / step) * step;
    const startY = Math.floor(worldTop / step) * step;

    // Minor lines
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= worldRight; x += step) {
      if (Math.round(x / step) % majorEvery === 0) continue;
      const sx = Math.round(x * zoom + camera.x) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = startY; y <= worldBottom; y += step) {
      if (Math.round(y / step) % majorEvery === 0) continue;
      const sy = Math.round(y * zoom + camera.y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    // Major lines
    ctx.strokeStyle = theme.gridLineMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= worldRight; x += step) {
      if (Math.round(x / step) % majorEvery !== 0) continue;
      const sx = Math.round(x * zoom + camera.x) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = startY; y <= worldBottom; y += step) {
      if (Math.round(y / step) % majorEvery !== 0) continue;
      const sy = Math.round(y * zoom + camera.y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
  } else if (gridStyle === 'ruled') {
    let step = 36;
    if (zoom < 0.4) step = 72;
    const startY = Math.floor(worldTop / step) * step;

    ctx.strokeStyle = theme.ruledLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = startY; y <= worldBottom; y += step) {
      const sy = Math.round(y * zoom + camera.y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
  }

  ctx.restore();
}

export function drawElement(
  ctx: CanvasRenderingContext2D,
  el: DrawingElement,
  overrideColor?: string
): void {
  const color = overrideColor ?? el.color;
  ctx.save();
  ctx.globalAlpha = el.opacity;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.kind === 'stroke') {
    drawStroke(ctx, el, color);
  } else {
    drawShape(ctx, el, color);
  }

  ctx.restore();
}

function drawStroke(ctx: CanvasRenderingContext2D, el: DrawingElement, color: string): void {
  const pts = el.points;
  if (pts.length === 0) return;

  if (el.brushType === 'highlighter') {
    ctx.globalAlpha = Math.min(el.opacity, 0.36);
    ctx.lineCap = 'square';
    ctx.lineWidth = el.size * 2.2;
    traceSmoothPath(ctx, pts);
    ctx.stroke();
    return;
  }

  if (el.brushType === 'chalk') {
    drawChalkStroke(ctx, pts, el.size, color, el.opacity);
    return;
  }

  // Default: Fountain / Gel Pen with velocity-sensitive tapering
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, el.size / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (pts.length < 4) {
    ctx.lineWidth = el.size;
    traceSmoothPath(ctx, pts);
    ctx.stroke();
    return;
  }

  // Segment-by-segment quadratic Bezier with smooth velocity-based width
  let prevWidth = el.size;
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];

    const mid1x = (p0.x + p1.x) / 2;
    const mid1y = (p0.y + p1.y) / 2;
    const mid2x = (p1.x + p2.x) / 2;
    const mid2y = (p1.y + p2.y) / 2;

    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const dt = Math.max(1, (p1.t ?? i * 16) - (p0.t ?? (i - 1) * 16));
    const velocity = dist / dt; // px/ms

    const pressureFactor =
      p1.pressure && p1.pressure > 0 && p1.pressure !== 0.5
        ? 0.55 + p1.pressure * 0.9
        : Math.max(0.62, Math.min(1.18, 1.12 - velocity * 0.18));

    const targetWidth = Math.max(1, el.size * pressureFactor);
    const w = prevWidth * 0.65 + targetWidth * 0.35;
    prevWidth = w;

    ctx.beginPath();
    ctx.lineWidth = w;
    ctx.moveTo(mid1x, mid1y);
    ctx.quadraticCurveTo(p1.x, p1.y, mid2x, mid2y);
    ctx.stroke();
  }
}

function drawChalkStroke(
  ctx: CanvasRenderingContext2D,
  pts: StrokePoint[],
  size: number,
  color: string,
  opacity: number
): void {
  ctx.fillStyle = color;
  // Soft base line
  ctx.globalAlpha = opacity * 0.45;
  ctx.lineWidth = size * 0.92;
  traceSmoothPath(ctx, pts);
  ctx.stroke();

  // Textured chalk speckles
  const grainsPerStep = Math.max(4, Math.round(size * 0.9));
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const steps = Math.max(1, Math.ceil(dist / 3));

    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const cx = p0.x + (p1.x - p0.x) * t;
      const cy = p0.y + (p1.y - p0.y) * t;

      for (let g = 0; g < grainsPerStep; g++) {
        const r1 = hash2d(i * 31 + s, g * 17);
        const r2 = hash2d(g * 23, i * 19 + s);
        const angle = r1 * Math.PI * 2;
        const rad = Math.sqrt(r2) * (size * 0.55);
        const gx = cx + Math.cos(angle) * rad;
        const gy = cy + Math.sin(angle) * rad;
        const grainSize = 0.7 + hash2d(gx, gy) * Math.max(1.2, size * 0.16);
        ctx.globalAlpha = opacity * (0.25 + hash2d(gy, gx) * 0.55);
        ctx.fillRect(gx, gy, grainSize, grainSize);
      }
    }
  }
}

function traceSmoothPath(ctx: CanvasRenderingContext2D, pts: StrokePoint[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

function drawShape(ctx: CanvasRenderingContext2D, el: DrawingElement, color: string): void {
  const { x, y, w, h, shapeType, size, points } = el;
  ctx.lineWidth = size;

  switch (shapeType) {
    case 'rect': {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, Math.min(8, Math.abs(w) * 0.1, Math.abs(h) * 0.1));
      ctx.stroke();
      break;
    }
    case 'sticky': {
      ctx.save();
      ctx.fillStyle = color;
      ctx.globalAlpha = el.opacity * 0.22;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      ctx.fill();
      ctx.globalAlpha = el.opacity;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, size * 0.7);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'ellipse': {
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'triangle': {
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'diamond': {
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h / 2);
      ctx.lineTo(x + w / 2, y + h);
      ctx.lineTo(x, y + h / 2);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'line': {
      const p0 = points[0] ?? { x, y };
      const p1 = points[1] ?? { x: x + w, y: y + h };
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      break;
    }
    case 'arrow': {
      const p0 = points[0] ?? { x, y };
      const p1 = points[1] ?? { x: x + w, y: y + h };
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      drawArrowHead(ctx, p0.x, p0.y, p1.x, p1.y, Math.max(10, size * 3.5));
      break;
    }
    case 'curved-arrow': {
      const p0 = points[0] ?? { x, y };
      const p1 = points[1] ?? { x: x + w, y: y + h };
      const mx = (p0.x + p1.x) / 2;
      const my = (p0.y + p1.y) / 2;
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      const curveOffset = Math.min(80, len * 0.28);
      const cx = mx - (dy / len) * curveOffset;
      const cy = my + (dx / len) * curveOffset;

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(cx, cy, p1.x, p1.y);
      ctx.stroke();
      drawArrowHead(ctx, cx, cy, p1.x, p1.y, Math.max(10, size * 3.5));
      break;
    }
  }
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  headLen: number
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLen * Math.cos(angle - Math.PI / 6),
    toY - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLen * Math.cos(angle + Math.PI / 6),
    toY - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.stroke();
}

export function drawLaserTrail(ctx: CanvasRenderingContext2D, trail: LaserTrailPoint[]): void {
  const now = Date.now();
  const maxAge = 1100;
  const active = trail.filter((p) => now - p.createdAt < maxAge);
  if (active.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 1; i < active.length; i++) {
    const p0 = active[i - 1];
    const p1 = active[i];
    const age = now - p1.createdAt;
    const alpha = Math.max(0, 1 - age / maxAge);

    // Outer glow
    ctx.strokeStyle = `rgba(255, 45, 85, ${alpha * 0.45})`;
    ctx.lineWidth = 10 * alpha + 2;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    // Inner core
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.95})`;
    ctx.lineWidth = 3 * alpha + 1;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function computeBoundsFromPoints(points: StrokePoint[], pad = 0): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(4, maxX - minX + pad * 2),
    h: Math.max(4, maxY - minY + pad * 2),
  };
}

export function getElementBounds(el: DrawingElement): { x: number; y: number; w: number; h: number } {
  if (el.kind === 'stroke') {
    return computeBoundsFromPoints(el.points, el.size);
  }
  const x = Math.min(el.x, el.x + el.w);
  const y = Math.min(el.y, el.y + el.h);
  const w = Math.abs(el.w);
  const h = Math.abs(el.h);
  return { x, y, w, h };
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestElement(
  el: DrawingElement,
  wx: number,
  wy: number,
  tolerance = 8
): boolean {
  const pad = tolerance + el.size * 0.6;
  if (el.kind === 'stroke') {
    const pts = el.points;
    if (pts.length === 0) return false;
    if (pts.length === 1) {
      return Math.hypot(wx - pts[0].x, wy - pts[0].y) <= pad;
    }
    for (let i = 1; i < pts.length; i++) {
      if (distToSegment(wx, wy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= pad) {
        return true;
      }
    }
    return false;
  }

  if (el.shapeType === 'line' || el.shapeType === 'arrow' || el.shapeType === 'curved-arrow') {
    const p0 = el.points[0] ?? { x: el.x, y: el.y };
    const p1 = el.points[1] ?? { x: el.x + el.w, y: el.y + el.h };
    return distToSegment(wx, wy, p0.x, p0.y, p1.x, p1.y) <= pad + 6;
  }

  const b = getElementBounds(el);
  return (
    wx >= b.x - pad &&
    wx <= b.x + b.w + pad &&
    wy >= b.y - pad &&
    wy <= b.y + b.h + pad
  );
}

export function precisionEraseElements(
  elements: DrawingElement[],
  wx: number,
  wy: number,
  radius: number
): { changed: boolean; nextElements: DrawingElement[] } {
  let changed = false;
  const nextElements: DrawingElement[] = [];

  for (const el of elements) {
    if (el.kind === 'shape') {
      if (hitTestElement(el, wx, wy, radius)) {
        changed = true;
        continue;
      }
      nextElements.push(el);
      continue;
    }

    // Split stroke around erased points
    const segments: StrokePoint[][] = [];
    let current: StrokePoint[] = [];
    let hitThisStroke = false;

    for (const pt of el.points) {
      if (Math.hypot(pt.x - wx, pt.y - wy) <= radius + el.size * 0.5) {
        hitThisStroke = true;
        if (current.length >= 2) {
          segments.push(current);
        }
        current = [];
      } else {
        current.push(pt);
      }
    }
    if (current.length >= 2) {
      segments.push(current);
    }

    if (!hitThisStroke) {
      nextElements.push(el);
    } else {
      changed = true;
      segments.forEach((seg, idx) => {
        const b = computeBoundsFromPoints(seg, el.size);
        nextElements.push({
          ...el,
          id: idx === 0 ? el.id : `${el.id}_s${idx}_${Date.now().toString(36)}`,
          points: seg,
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
        });
      });
    }
  }

  return { changed, nextElements };
}

export function getSelectionBounds(
  elements: DrawingElement[],
  notes: NoteCard[],
  selection: SelectionState
): { x: number; y: number; w: number; h: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;

  for (const el of elements) {
    if (!selection.elementIds.includes(el.id)) continue;
    const b = getElementBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
    count++;
  }

  for (const note of notes) {
    if (!selection.noteIds.includes(note.id)) continue;
    minX = Math.min(minX, note.x);
    minY = Math.min(minY, note.y);
    maxX = Math.max(maxX, note.x + note.width);
    maxY = Math.max(maxY, note.y + note.height);
    count++;
  }

  if (count === 0) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function translateElement(el: DrawingElement, dx: number, dy: number): DrawingElement {
  return {
    ...el,
    x: el.x + dx,
    y: el.y + dy,
    points: el.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
  };
}

export function getContentBounds(
  elements: DrawingElement[],
  notes: NoteCard[]
): { x: number; y: number; w: number; h: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;

  for (const el of elements) {
    const b = getElementBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
    count++;
  }

  for (const note of notes) {
    minX = Math.min(minX, note.x);
    minY = Math.min(minY, note.y);
    maxX = Math.max(maxX, note.x + note.width);
    maxY = Math.max(maxY, note.y + note.height);
    count++;
  }

  if (count === 0) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
