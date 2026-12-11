import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Bold, Italic, Underline, Strikethrough, AlignLeft, AlignCenter, AlignRight,
  Plus, Trash2, Download, Share2, FileText, Table2, Undo2, Redo2, Search,
  Sparkles, Check, Copy, X, Upload, Columns, Rows, Palette, PaintBucket,
  Maximize2, Minimize2, FileSpreadsheet, FileCode, FileJson, Printer,
  Radio, ExternalLink, ChevronDown, CheckSquare, Square, Quote, Heading1,
  Heading2, Type, AlertCircle, RotateCcw, ArrowUpDown, FolderOpen, Layers,
  Sun, Moon, ArrowRightLeft, FilePlus2, Home,
  DollarSign, Percent, Hash, List, Code2, Minus, ArrowUp, ArrowDown, Eraser
} from 'lucide-react';

// ============================================================================
// UTILITY HELPERS
// ============================================================================

const STORAGE_KEY = 'flexsheet_docs_workbook_v2';
const DARK_MODE_STORAGE_KEY = 'flexsheet_docs_dark_mode_v1';
const PREFS_STORAGE_KEY = 'flexsheet_docs_prefs_v1';
const BROADCAST_CHANNEL_NAME = 'flexsheet_docs_live_sync_v1';

function colIndexToLetter(index) {
  let letter = '';
  let n = index;
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

function letterToColIndex(letters) {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

function parseCellRef(ref) {
  const m = /^([A-Za-z]+)(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const c = letterToColIndex(m[1]);
  const r = parseInt(m[2], 10) - 1;
  if (r < 0 || c < 0) return null;
  return { r, c };
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function safeCopyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  let clean = str.replace(/-/g, '+').replace(/_/g, '/');
  while (clean.length % 4 !== 0) clean += '=';
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeWorkbookToCode(wb) {
  const json = JSON.stringify(wb);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

function compactWorkbook(wb) {
  return {
    ...wb,
    sheets: (wb.sheets || []).map((s) => {
      if (s.type === 'doc') {
        return {
          id: s.id,
          name: s.name,
          type: 'doc',
          docBlocks: s.docBlocks || []
        };
      }
      const cleanCells = {};
      if (s.cells) {
        for (const [k, cell] of Object.entries(s.cells)) {
          if (!cell) continue;
          const clean = {};
          if (cell.value) clean.value = cell.value;
          if (cell.bold) clean.bold = true;
          if (cell.italic) clean.italic = true;
          if (cell.underline) clean.underline = true;
          if (cell.strike) clean.strike = true;
          if (cell.align && cell.align !== 'left') clean.align = cell.align;
          if (cell.color) clean.color = cell.color;
          if (cell.bg) clean.bg = cell.bg;
          if (cell.fontSize && cell.fontSize !== 'md') clean.fontSize = cell.fontSize;
          if (cell.numFormat) clean.numFormat = cell.numFormat;
          if (cell.docTitle) clean.docTitle = cell.docTitle;
          if (cell.docContent) clean.docContent = cell.docContent;
          if (Object.keys(clean).length > 0) cleanCells[k] = clean;
        }
      }
      const out = {
        id: s.id,
        name: s.name,
        type: 'grid',
        rowCount: s.rowCount,
        colCount: s.colCount,
        cells: cleanCells
      };
      if (s.colHeaders && Object.keys(s.colHeaders).length > 0) {
        out.colHeaders = s.colHeaders;
      }
      return out;
    })
  };
}

async function encodeWorkbookCompressed(wb) {
  const json = JSON.stringify(compactWorkbook(wb));
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const compressedBuffer = await new Response(cs.readable).arrayBuffer();
    return 'z:' + bytesToBase64Url(new Uint8Array(compressedBuffer));
  }
  return bytesToBase64Url(bytes);
}

function decodeCodeToWorkbook(code) {
  let clean = code.trim();
  for (const prefix of ['#flexsheet=', '#f=']) {
    const idx = clean.indexOf(prefix);
    if (idx !== -1) {
      clean = clean.slice(idx + prefix.length);
      break;
    }
  }
  const bytes = base64UrlToBytes(clean);
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json);
  if (!parsed || !Array.isArray(parsed.sheets) || parsed.sheets.length === 0) {
    throw new Error('Invalid workbook structure');
  }
  return parsed;
}

async function decodeCodeToWorkbookAsync(code) {
  let clean = code.trim();
  for (const prefix of ['#flexsheet=', '#f=']) {
    const idx = clean.indexOf(prefix);
    if (idx !== -1) {
      clean = clean.slice(idx + prefix.length);
      break;
    }
  }
  if (clean.startsWith('z:')) {
    const compressedBytes = base64UrlToBytes(clean.slice(2));
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Browser does not support DecompressionStream');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const decompressedBuffer = await new Response(ds.readable).arrayBuffer();
    const json = new TextDecoder().decode(decompressedBuffer);
    const parsed = JSON.parse(json);
    if (!parsed || !Array.isArray(parsed.sheets) || parsed.sheets.length === 0) {
      throw new Error('Invalid workbook structure');
    }
    return parsed;
  }
  return decodeCodeToWorkbook(clean);
}

function extractShortShareId(input) {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  const hashMatch = /#s=([a-z0-9_-]{4,16})/i.exec(trimmed);
  if (hashMatch) return hashMatch[1];
  const queryMatch = /[?&]s=([a-z0-9_-]{4,16})/i.exec(trimmed);
  if (queryMatch) return queryMatch[1];
  if (/^[a-z0-9_-]{4,16}$/i.test(trimmed)) return trimmed;
  return null;
}

function triggerDownload(content, filename, mimeType) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================================
// SAFE FORMULA EVALUATOR (Zero eval / Zero new Function)
// ============================================================================

function evaluateCellValue(rawValue, cells, visited = new Set()) {
  if (rawValue === undefined || rawValue === null) return '';
  const str = String(rawValue);
  if (!str.startsWith('=')) return str;

  const expr = str.slice(1).trim();
  if (!expr) return '';

  const getNum = (r, c) => {
    const key = cellKey(r, c);
    if (visited.has(key)) return 0;
    const nextVisited = new Set(visited);
    nextVisited.add(key);
    const val = evaluateCellValue(cells[key]?.value ?? '', cells, nextVisited);
    const num = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(num) ? num : 0;
  };

  const getRawResolved = (r, c) => {
    const key = cellKey(r, c);
    if (visited.has(key)) return '';
    const nextVisited = new Set(visited);
    nextVisited.add(key);
    return evaluateCellValue(cells[key]?.value ?? '', cells, nextVisited);
  };

  const isNumericString = (v) => {
    const cleaned = String(v).trim().replace(/[,$₹%]/g, '');
    return cleaned !== '' && /^-?\d+(\.\d+)?$/.test(cleaned);
  };

  const getRangeValues = (rangeStr, includeNonNumeric = false) => {
    const parts = rangeStr.split(',').map(s => s.trim()).filter(Boolean);
    const nums = [];
    let nonEmptyCount = 0;
    for (const part of parts) {
      if (part.includes(':')) {
        const [startStr, endStr] = part.split(':');
        const s = parseCellRef(startStr);
        const e = parseCellRef(endStr);
        if (s && e) {
          const rMin = Math.min(s.r, e.r);
          const rMax = Math.max(s.r, e.r);
          const cMin = Math.min(s.c, e.c);
          const cMax = Math.max(s.c, e.c);
          for (let r = rMin; r <= rMax; r++) {
            for (let c = cMin; c <= cMax; c++) {
              const resolved = String(getRawResolved(r, c)).trim();
              if (resolved !== '') {
                nonEmptyCount++;
                if (isNumericString(resolved) || includeNonNumeric) {
                  nums.push(getNum(r, c));
                }
              }
            }
          }
        }
      } else {
        const ref = parseCellRef(part);
        if (ref) {
          const resolved = String(getRawResolved(ref.r, ref.c)).trim();
          if (resolved !== '') {
            nonEmptyCount++;
            if (isNumericString(resolved) || includeNonNumeric) {
              nums.push(getNum(ref.r, ref.c));
            }
          }
        } else {
          const n = parseFloat(part);
          if (Number.isFinite(n)) {
            nonEmptyCount++;
            nums.push(n);
          }
        }
      }
    }
    return { nums, nonEmptyCount };
  };

  const splitTopArgs = (argStr) => {
    const args = [];
    let cur = '';
    let depth = 0;
    let inQuotes = false;
    for (let i = 0; i < argStr.length; i++) {
      const ch = argStr[i];
      if (ch === '"') inQuotes = !inQuotes;
      if (!inQuotes) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        else if (ch === ',' && depth === 0) {
          args.push(cur.trim());
          cur = '';
          continue;
        }
      }
      cur += ch;
    }
    if (cur.trim() !== '') args.push(cur.trim());
    return args;
  };

  const resolveOperand = (token) => {
    const t = token.trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
      return t.slice(1, -1);
    }
    const ref = parseCellRef(t);
    if (ref) return String(getRawResolved(ref.r, ref.c));
    if (t.includes('(')) return evaluateCellValue('=' + t, cells, visited);
    return t;
  };

  // IF(cond, trueVal, falseVal)
  const ifMatch = /^IF\((.+)\)$/i.exec(expr);
  if (ifMatch) {
    const args = splitTopArgs(ifMatch[1]);
    if (args.length >= 2) {
      const cond = args[0];
      const condMatch = /^(.+?)(>=|<=|!=|<>|=|>|<)(.+)$/.exec(cond);
      let isTrue = false;
      if (condMatch) {
        const leftRaw = resolveOperand(condMatch[1]);
        const op = condMatch[2];
        const rightRaw = resolveOperand(condMatch[3]);
        const leftNum = parseFloat(String(leftRaw).replace(/[,$₹%]/g, ''));
        const rightNum = parseFloat(String(rightRaw).replace(/[,$₹%]/g, ''));
        const bothNum = isNumericString(leftRaw) && isNumericString(rightRaw) && Number.isFinite(leftNum) && Number.isFinite(rightNum);
        const a = bothNum ? leftNum : String(leftRaw).trim();
        const b = bothNum ? rightNum : String(rightRaw).trim();
        if (op === '=') isTrue = a === b;
        else if (op === '!=' || op === '<>') isTrue = a !== b;
        else if (op === '>') isTrue = a > b;
        else if (op === '<') isTrue = a < b;
        else if (op === '>=') isTrue = a >= b;
        else if (op === '<=') isTrue = a <= b;
      } else {
        const v = resolveOperand(cond);
        isTrue = Boolean(v && v !== '0' && v.toLowerCase() !== 'false');
      }
      const chosen = isTrue ? args[1] : (args[2] ?? '');
      return resolveOperand(chosen);
    }
  }

  // CONCAT / CONCATENATE
  const concatMatch = /^CONCAT(?:ENATE)?\((.+)\)$/i.exec(expr);
  if (concatMatch) {
    return splitTopArgs(concatMatch[1]).map(resolveOperand).join('');
  }

  // ROUND(expr, decimals) & ABS(expr)
  const roundMatch = /^ROUND\((.+)\)$/i.exec(expr);
  if (roundMatch) {
    const args = splitTopArgs(roundMatch[1]);
    const val = parseFloat(evaluateCellValue('=' + args[0], cells, visited));
    const dec = args[1] !== undefined ? parseInt(args[1], 10) : 0;
    if (!Number.isFinite(val)) return '#ERR';
    return val.toFixed(Math.max(0, Math.min(6, Number.isFinite(dec) ? dec : 0)));
  }

  const absMatch = /^ABS\((.+)\)$/i.exec(expr);
  if (absMatch) {
    const val = parseFloat(evaluateCellValue('=' + absMatch[1], cells, visited));
    if (!Number.isFinite(val)) return '#ERR';
    return String(Math.abs(val));
  }

  const evalAggregate = (fnName, argStr) => {
    const fn = fnName.toUpperCase();
    const { nums, nonEmptyCount } = getRangeValues(argStr);
    if (fn === 'COUNT') return String(nums.length);
    if (fn === 'COUNTA') return String(nonEmptyCount);
    if (nums.length === 0) return '0';
    if (fn === 'SUM') {
      const total = nums.reduce((a, b) => a + b, 0);
      return Number.isInteger(total) ? String(total) : total.toFixed(2);
    }
    if (fn === 'AVG' || fn === 'AVERAGE') {
      const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      return Number.isInteger(avg) ? String(avg) : avg.toFixed(2);
    }
    if (fn === 'MIN') return String(Math.min(...nums));
    if (fn === 'MAX') return String(Math.max(...nums));
    return '0';
  };

  // Single aggregate formula
  const fnMatch = /^(SUM|AVG|AVERAGE|MIN|MAX|COUNT|COUNTA)\(([^)]+)\)$/i.exec(expr);
  if (fnMatch) {
    return evalAggregate(fnMatch[1], fnMatch[2]);
  }

  // Arithmetic expression parser with inline aggregate expansion (+, -, *, /, ^)
  try {
    const expandedFns = expr.replace(/\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT|COUNTA)\(([^)]+)\)/gi, (_, fn, args) =>
      evalAggregate(fn, args)
    );
    const replaced = expandedFns.replace(/\b([A-Za-z]+\d+)\b/g, (m) => {
      const ref = parseCellRef(m);
      return ref ? String(getNum(ref.r, ref.c)) : '0';
    });
    const tokens = replaced.match(/(\d+\.?\d*|[+\-*/^()])/g);
    if (!tokens || tokens.join('') !== replaced.replace(/\s+/g, '')) {
      return '#ERR';
    }
    let pos = 0;
    const parseExpr = () => {
      let left = parseTerm();
      while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
        const op = tokens[pos++];
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };
    const parseTerm = () => {
      let left = parsePower();
      while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
        const op = tokens[pos++];
        const right = parsePower();
        if (op === '/') {
          if (right === 0) throw new Error('DIV0');
          left = left / right;
        } else {
          left = left * right;
        }
      }
      return left;
    };
    const parsePower = () => {
      let left = parseFactor();
      while (pos < tokens.length && tokens[pos] === '^') {
        pos++;
        const right = parseFactor();
        left = Math.pow(left, right);
      }
      return left;
    };
    const parseFactor = () => {
      if (tokens[pos] === '-') {
        pos++;
        return -parseFactor();
      }
      if (tokens[pos] === '(') {
        pos++;
        const val = parseExpr();
        if (tokens[pos] === ')') pos++;
        return val;
      }
      const val = parseFloat(tokens[pos++]);
      if (!Number.isFinite(val)) throw new Error('NAN');
      return val;
    };
    const result = parseExpr();
    if (!Number.isFinite(result)) return '#ERR';
    return Number.isInteger(result) ? String(result) : result.toFixed(2);
  } catch (e) {
    return e.message === 'DIV0' ? '#DIV/0!' : '#ERR';
  }
}

function formatCellDisplay(val, numFormat) {
  if (!numFormat || val === '' || val === undefined || val === null) return val;
  const str = String(val).trim();
  const num = Number(str.replace(/[,$₹%]/g, ''));
  if (!Number.isFinite(num) || !/^[-+$₹,.%\d\s]+$/.test(str)) return val;
  if (numFormat === 'currency') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(num);
  }
  if (numFormat === 'percent') {
    const pct = Math.abs(num) <= 1 && !str.includes('%') ? num * 100 : num;
    return `${Number.isInteger(pct) ? pct : pct.toFixed(1).replace(/\.0$/, '')}%`;
  }
  if (numFormat === 'number') {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(num);
  }
  return val;
}

// ============================================================================
// PURE FRONTEND EXPORTERS (Excel XML, Pure-JS PDF, CSV, TSV, Markdown, HTML, JSON)
// ============================================================================

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildExcelXml(workbook) {
  const styleMap = new Map();
  const stylesXml = [];
  const getStyleId = (cell) => {
    const key = JSON.stringify({
      b: !!cell?.bold,
      i: !!cell?.italic,
      u: !!cell?.underline,
      s: !!cell?.strike,
      a: cell?.align || 'left',
      bg: cell?.bg || '',
      c: cell?.color || ''
    });
    if (styleMap.has(key)) return styleMap.get(key);
    const id = `s${styleMap.size + 1}`;
    styleMap.set(key, id);
    const alignMap = { left: 'Left', center: 'Center', right: 'Right' };
    const fontAttrs = [
      cell?.bold ? 'ss:Bold="1"' : '',
      cell?.italic ? 'ss:Italic="1"' : '',
      cell?.underline ? 'ss:Underline="Single"' : '',
      cell?.strike ? 'ss:StrikeThrough="1"' : '',
      cell?.color ? `ss:Color="${cell.color}"` : ''
    ].filter(Boolean).join(' ');
    const interior = cell?.bg
      ? `<Interior ss:Color="${cell.bg}" ss:Pattern="Solid"/>`
      : '';
    stylesXml.push(
      `<Style ss:ID="${id}">` +
      `<Alignment ss:Horizontal="${alignMap[cell?.align || 'left']}" ss:Vertical="Top" ss:WrapText="1"/>` +
      `<Font ss:FontName="Calibri" ss:Size="11" ${fontAttrs}/>` +
      interior +
      `</Style>`
    );
    return id;
  };

  const worksheets = workbook.sheets.map((sheet) => {
    const safeName = escapeXml(sheet.name.slice(0, 31).replace(/[\\/*?:[\]]/g, '_'));
    if (sheet.type === 'doc') {
      const rows = (sheet.docBlocks || []).map((b) => {
        const styleId = getStyleId({ bold: b.type === 'h1' || b.type === 'h2' || b.bold, italic: b.italic });
        const prefix =
          b.type === 'todo' ? (b.checked ? '[x] ' : '[ ] ') :
          b.type === 'bullet' ? '• ' :
          b.type === 'callout' ? '[Note] ' :
          b.type === 'quote' ? '> ' :
          b.type === 'divider' ? '---' : '';
        return `<Row><Cell ss:StyleID="${styleId}"><Data ss:Type="String">${escapeXml(prefix + (b.type === 'divider' ? '' : b.text))}</Data></Cell></Row>`;
      }).join('');
      return `<Worksheet ss:Name="${safeName}"><Table><Column ss:Width="520"/>${rows}</Table></Worksheet>`;
    }

    const colXml = Array.from({ length: sheet.colCount }, (_, c) => {
      const w = sheet.colWidths?.[c] ? Math.round(sheet.colWidths[c] * 0.75) : 150;
      return `<Column ss:Width="${w}"/>`;
    }).join('');

    const headerCells = Array.from({ length: sheet.colCount }, (_, c) => {
      const hTitle = sheet.colHeaders?.[c] || colIndexToLetter(c);
      const st = getStyleId({ bold: true, bg: '#EEF2FF', color: '#1E293B' });
      return `<Cell ss:StyleID="${st}"><Data ss:Type="String">${escapeXml(hTitle)}</Data></Cell>`;
    }).join('');

    const rowsXml = [`<Row>${headerCells}</Row>`];
    for (let r = 0; r < sheet.rowCount; r++) {
      let hasAny = false;
      const cellsXml = [];
      for (let c = 0; c < sheet.colCount; c++) {
        const cell = sheet.cells[cellKey(r, c)];
        const val = evaluateCellValue(cell?.value ?? '', sheet.cells);
        const docNote = cell?.docContent ? `\n[Doc: ${cell.docTitle || 'Notes'}] ${cell.docContent}` : '';
        const fullText = val + docNote;
        if (fullText.trim()) hasAny = true;
        const st = getStyleId(cell);
        const isNum = !docNote && fullText !== '' && !Number.isNaN(Number(fullText)) && !/^0\d/.test(fullText);
        cellsXml.push(
          `<Cell ss:StyleID="${st}"><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(fullText)}</Data></Cell>`
        );
      }
      if (hasAny || r < 5) {
        rowsXml.push(`<Row>${cellsXml.join('')}</Row>`);
      }
    }
    return `<Worksheet ss:Name="${safeName}"><Table>${colXml}${rowsXml.join('')}</Table></Worksheet>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Top" ss:WrapText="1"/>
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  ${stylesXml.join('\n  ')}
 </Styles>
 ${worksheets}
</Workbook>`;
}

function buildDelimited(sheet, delimiter = ',') {
  const escapeField = (v) => {
    const s = String(v ?? '');
    if (s.includes(delimiter) || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  if (sheet.type === 'doc') {
    

  return (sheet.docBlocks || [])
      .map(b => escapeField((b.type === 'todo' ? (b.checked ? '[x] ' : '[ ] ') : '') + b.text))
      .join('\n');
  }
  const lines = [];
  const headers = Array.from({ length: sheet.colCount }, (_, c) =>
    escapeField(sheet.colHeaders?.[c] || colIndexToLetter(c))
  );
  lines.push(headers.join(delimiter));
  for (let r = 0; r < sheet.rowCount; r++) {
    const rowVals = [];
    let nonEmpty = false;
    for (let c = 0; c < sheet.colCount; c++) {
      const val = evaluateCellValue(sheet.cells[cellKey(r, c)]?.value ?? '', sheet.cells);
      if (val.trim()) nonEmpty = true;
      rowVals.push(escapeField(val));
    }
    if (nonEmpty) lines.push(rowVals.join(delimiter));
  }
  return lines.join('\n');
}

function buildMarkdown(workbook) {
  const parts = [`# ${workbook.title}\n`];
  for (const sheet of workbook.sheets) {
    parts.push(`## ${sheet.name}\n`);
    if (sheet.type === 'doc') {
      for (const b of sheet.docBlocks || []) {
        if (b.type === 'h1') parts.push(`### ${b.text}\n`);
        else if (b.type === 'h2') parts.push(`#### ${b.text}\n`);
        else if (b.type === 'todo') parts.push(`- [${b.checked ? 'x' : ' '}] ${b.text}`);
        else if (b.type === 'bullet') parts.push(`- ${b.text}`);
        else if (b.type === 'code') parts.push(`\`\`\`\n${b.text}\n\`\`\`\n`);
        else if (b.type === 'callout') parts.push(`> **Note:** ${b.text}\n`);
        else if (b.type === 'divider') parts.push(`---\n`);
        else if (b.type === 'quote') parts.push(`> ${b.text}\n`);
        else parts.push(`${b.text}\n`);
      }
      parts.push('');
      continue;
    }
    const headers = Array.from({ length: sheet.colCount }, (_, c) => sheet.colHeaders?.[c] || colIndexToLetter(c));
    parts.push(`| ${headers.join(' | ')} |`);
    parts.push(`| ${headers.map(() => '---').join(' | ')} |`);
    const nestedDocs = [];
    for (let r = 0; r < sheet.rowCount; r++) {
      const vals = [];
      let any = false;
      for (let c = 0; c < sheet.colCount; c++) {
        const cell = sheet.cells[cellKey(r, c)];
        const v = evaluateCellValue(cell?.value ?? '', sheet.cells).replace(/\n/g, ' ').replace(/\|/g, '\\|');
        if (v.trim()) any = true;
        vals.push(v);
        if (cell?.docContent) {
          nestedDocs.push({ ref: `${colIndexToLetter(c)}${r + 1}`, title: cell.docTitle || 'Attached Doc', content: cell.docContent });
        }
      }
      if (any) parts.push(`| ${vals.join(' | ')} |`);
    }
    if (nestedDocs.length > 0) {
      parts.push('\n### Embedded Cell Documents\n');
      for (const d of nestedDocs) {
        parts.push(`#### ${d.ref} — ${d.title}\n${d.content}\n`);
      }
    }
    parts.push('');
  }
  return parts.join('\n');
}

function buildStandaloneHtml(workbook) {
  const body = workbook.sheets.map((sheet) => {
    if (sheet.type === 'doc') {
      const blocks = (sheet.docBlocks || []).map((b) => {
        const txt = escapeXml(b.text).replace(/\n/g, '<br/>');
        if (b.type === 'h1') return `<h2>${txt}</h2>`;
        if (b.type === 'h2') return `<h3>${txt}</h3>`;
        if (b.type === 'todo') return `<p>${b.checked ? '&#9745;' : '&#9744;'} ${txt}</p>`;
        if (b.type === 'bullet') return `<ul><li>${txt}</li></ul>`;
        if (b.type === 'code') return `<pre style="background:#f1f5f9;padding:10px;border-radius:8px;overflow:auto;"><code>${txt}</code></pre>`;
        if (b.type === 'callout') return `<div style="background:#eef2ff;border-left:4px solid #6366f1;padding:10px 14px;border-radius:8px;margin:8px 0;">${txt}</div>`;
        if (b.type === 'divider') return `<hr style="border:none;border-top:1px solid #cbd5e1;margin:14px 0;"/>`;
        if (b.type === 'quote') return `<blockquote>${txt}</blockquote>`;
        return `<p>${txt}</p>`;
      }).join('');
      return `<section><h1>${escapeXml(sheet.name)}</h1>${blocks}</section>`;
    }
    const ths = Array.from({ length: sheet.colCount }, (_, c) =>
      `<th>${escapeXml(sheet.colHeaders?.[c] || colIndexToLetter(c))}</th>`
    ).join('');
    const trs = [];
    for (let r = 0; r < sheet.rowCount; r++) {
      let any = false;
      const tds = [];
      for (let c = 0; c < sheet.colCount; c++) {
        const cell = sheet.cells[cellKey(r, c)];
        const val = evaluateCellValue(cell?.value ?? '', sheet.cells);
        if (val.trim() || cell?.docContent) any = true;
        const style = [
          cell?.bold ? 'font-weight:700' : '',
          cell?.italic ? 'font-style:italic' : '',
          cell?.underline ? 'text-decoration:underline' : '',
          cell?.strike ? 'text-decoration:line-through' : '',
          cell?.align ? `text-align:${cell.align}` : '',
          cell?.bg ? `background:${cell.bg}` : '',
          cell?.color ? `color:${cell.color}` : ''
        ].filter(Boolean).join(';');
        const docHtml = cell?.docContent
          ? `<div style="margin-top:6px;padding:6px 8px;background:#eef2ff;border-left:3px solid #4f46e5;font-size:12px;"><strong>${escapeXml(cell.docTitle || 'Doc')}:</strong> ${escapeXml(cell.docContent).replace(/\n/g, '<br/>')}</div>`
          : '';
        tds.push(`<td style="${style}">${escapeXml(val).replace(/\n/g, '<br/>')}${docHtml}</td>`);
      }
      if (any) trs.push(`<tr>${tds.join('')}</tr>`);
    }
    return `<section><h1>${escapeXml(sheet.name)}</h1><table><thead><tr>${ths}</tr></thead><tbody>${trs.join('')}</tbody></table></section>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeXml(workbook.title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; color: #0f172a; max-width: 1100px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
  h1 { font-size: 22px; margin: 28px 0 12px; color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 24px; table-layout: auto; }
  th, td { border: 1px solid #cbd5e1; padding: 10px 12px; vertical-align: top; word-break: break-word; white-space: pre-wrap; font-size: 13px; }
  th { background: #f1f5f9; text-align: left; font-weight: 700; }
  blockquote { border-left: 4px solid #6366f1; margin: 12px 0; padding: 6px 14px; background: #f8fafc; color: #334155; }
</style>
</head>
<body>
  <header style="margin-bottom:24px;"><strong style="font-size:26px;">${escapeXml(workbook.title)}</strong></header>
  ${body}
</body>
</html>`;
}

// Lightweight Pure-JS PDF 1.4 Writer (generates real downloadable .pdf files with zero dependencies)
function buildPdfBlob(workbook) {
  const cleanAscii = (s) =>
    String(s ?? '')
      .replace(/[^\x20-\x7E\n]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const wrapText = (text, maxChars) => {
    const out = [];
    for (const para of String(text || '').split('\n')) {
      const words = para.split(/\s+/);
      let line = '';
      for (const w of words) {
        if (!line) line = w;
        else if (line.length + 1 + w.length <= maxChars) line += ' ' + w;
        else {
          out.push(line);
          line = w;
        }
      }
      out.push(line);
    }
    return out;
  };

  const lines = [];
  lines.push({ text: workbook.title, bold: true, size: 16 });
  lines.push({ text: `Exported from FlexSheet Docs — ${new Date().toLocaleDateString()}`, bold: false, size: 9 });
  lines.push({ text: '', bold: false, size: 8 });

  for (const sheet of workbook.sheets) {
    lines.push({ text: `SHEET: ${sheet.name}`, bold: true, size: 13 });
    lines.push({ text: '--------------------------------------------------------------------------------', bold: false, size: 9 });
    if (sheet.type === 'doc') {
      for (const b of sheet.docBlocks || []) {
        const prefix = b.type === 'todo' ? (b.checked ? '[x] ' : '[ ] ') : b.type === 'quote' ? '> ' : '';
        const wrapped = wrapText(prefix + b.text, 85);
        for (const wl of wrapped) {
          lines.push({ text: wl, bold: b.type === 'h1' || b.type === 'h2' || b.bold, size: b.type === 'h1' ? 12 : 10 });
        }
      }
    } else {
      const headers = Array.from({ length: sheet.colCount }, (_, c) => sheet.colHeaders?.[c] || colIndexToLetter(c));
      lines.push({ text: headers.join('  |  '), bold: true, size: 9 });
      for (let r = 0; r < sheet.rowCount; r++) {
        const rowItems = [];
        let hasData = false;
        for (let c = 0; c < sheet.colCount; c++) {
          const cell = sheet.cells[cellKey(r, c)];
          const v = evaluateCellValue(cell?.value ?? '', sheet.cells).replace(/\n/g, ' ');
          if (v.trim() || cell?.docContent) hasData = true;
          rowItems.push(v || '-');
        }
        if (hasData) {
          const wrapped = wrapText(`Row ${r + 1}: ` + rowItems.join('  |  '), 88);
          for (const wl of wrapped) lines.push({ text: wl, bold: false, size: 9 });
          for (let c = 0; c < sheet.colCount; c++) {
            const cell = sheet.cells[cellKey(r, c)];
            if (cell?.docContent) {
              const docWrapped = wrapText(`   [Doc ${colIndexToLetter(c)}${r + 1}: ${cell.docTitle || 'Note'}] ${cell.docContent}`, 84);
              for (const dl of docWrapped) lines.push({ text: dl, bold: false, size: 8 });
            }
          }
        }
      }
    }
    lines.push({ text: '', bold: false, size: 10 });
  }

  // Paginate (A4 portrait: 595 x 842 pt)
  const pages = [];
  let current = [];
  let y = 795;
  for (const item of lines) {
    const lineHeight = item.size + 5;
    if (y - lineHeight < 48) {
      pages.push(current);
      current = [];
      y = 795;
    }
    current.push({ ...item, y });
    y -= lineHeight;
  }
  if (current.length > 0) pages.push(current);

  const objects = [];
  const addObj = (str) => {
    objects.push(str);
    return objects.length;
  };

  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pageIds = [];
  const pagesContainerId = objects.length + 1 + pages.length * 2;

  for (const pg of pages) {
    const streamLines = ['BT'];
    for (const ln of pg) {
      const f = ln.bold ? 'F2' : 'F1';
      streamLines.push(`/${f} ${ln.size} Tf`);
      streamLines.push(`1 0 0 1 44 ${ln.y} Tm`);
      streamLines.push(`(${cleanAscii(ln.text)}) Tj`);
    }
    streamLines.push('ET');
    const stream = streamLines.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesContainerId} 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> ` +
      `/Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  const realPagesId = addObj(`<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  const catalogId = addObj(`<< /Type /Catalog /Pages ${realPagesId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

// ============================================================================
// INITIAL SAMPLE WORKBOOK (Demonstrates Anti-Squeeze, Formulas & Docs-in-Cells)
// ============================================================================

function createBlankWorkbook() {
  return {
    title: 'Untitled FlexSheet',
    activeSheetId: 'sheet-1',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sheet 1',
        type: 'grid',
        rowCount: 12,
        colCount: 6,
        colHeaders: {},
        colWidths: {},
        cells: {}
      }
    ]
  };
}

function createInitialWorkbook() {
  return {
    title: 'FlexSheet Docs Workspace',
    activeSheetId: 'sheet-1',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Product Roadmap',
        type: 'grid',
        rowCount: 10,
        colCount: 6,
        colHeaders: {
          0: 'Initiative',
          1: 'Detailed Scope (Auto-Expands!)',
          2: 'Owner',
          3: 'Status',
          4: 'Est. Hours',
          5: 'Budget ($)'
        },
        colWidths: {},
        cells: {
          '0,0': { value: 'Auto-Flex Grid Engine', bold: true },
          '0,1': {
            value: 'Long paragraphs never squeeze or clip! Every block automatically wraps and expands row height and column width so you can write full notes directly inside spreadsheet blocks.',
            docTitle: 'Architecture Spec — Auto-Flex Grid',
            docContent: 'Key Goals:\n- Zero text clipping or horizontal squeezing\n- Unlimited dynamic rows and columns\n- Slash commands (/) for instant formatting and formulas\n- 100% browser localStorage persistence'
          },
          '0,2': { value: 'Aarav Patel' },
          '0,3': { value: '✓ Done', bold: true, bg: '#DCFCE7', color: '#166534', align: 'center' },
          '0,4': { value: '24', align: 'right' },
          '0,5': { value: '1800', align: 'right' },

          '1,0': { value: 'Docs Inside Cells', bold: true },
          '1,1': {
            value: 'Click the indigo Doc badge on any cell (or type /doc) to open a rich nested document drawer right inside that cell. Perfect for briefs, specs, and meeting notes.',
            docTitle: 'Nested Doc Guide',
            docContent: 'You can attach full multi-paragraph documents inside any spreadsheet cell, OR add a dedicated Doc Tab at the bottom bar.'
          },
          '1,2': { value: 'Meera Shah' },
          '1,3': { value: '⏳ In Progress', bold: true, bg: '#FEF3C7', color: '#92400E', align: 'center' },
          '1,4': { value: '18', align: 'right' },
          '1,5': { value: '1450', align: 'right' },

          '2,0': { value: 'Zero-Backend Export & Share', bold: true },
          '2,1': { value: 'Export to Excel (.xls), PDF, CSV, TSV, Markdown, HTML, and JSON directly from your browser. Share across devices via URL hash links or portable Share Codes.' },
          '2,2': { value: 'Rohan Mehta' },
          '2,3': { value: '✓ Done', bold: true, bg: '#DCFCE7', color: '#166534', align: 'center' },
          '2,4': { value: '16', align: 'right' },
          '2,5': { value: '1200', align: 'right' },

          '3,0': { value: 'Slash Commands & Formulas', bold: true },
          '3,1': { value: 'Type / in any cell to trigger bold, italic, strikethrough, date, status tags, or live formulas like =SUM(E1:E4) and =AVG(F1:F4).' },
          '3,2': { value: 'Priya Nair' },
          '3,3': { value: '✓ Done', bold: true, bg: '#DCFCE7', color: '#166534', align: 'center' },
          '3,4': { value: '12', align: 'right' },
          '3,5': { value: '950', align: 'right' },

          '4,0': { value: 'TOTALS (Live Formula)', bold: true, bg: '#EEF2FF', color: '#312E81' },
          '4,1': { value: 'Automatically calculated from rows above — edit any number in columns E or F to watch it update!', italic: true, bg: '#EEF2FF' },
          '4,2': { value: '4 Tasks', align: 'center', bg: '#EEF2FF', bold: true },
          '4,3': { value: '75% Ready', align: 'center', bg: '#EEF2FF', bold: true, color: '#4338CA' },
          '4,4': { value: '=SUM(E1:E4)', bold: true, align: 'right', bg: '#EEF2FF', color: '#312E81' },
          '4,5': { value: '=SUM(F1:F4)', bold: true, align: 'right', bg: '#EEF2FF', color: '#312E81' },

          '5,0': { value: 'AVERAGE', bold: true, bg: '#F8FAFC', color: '#475569' },
          '5,4': { value: '=AVG(E1:E4)', align: 'right', bg: '#F8FAFC', italic: true },
          '5,5': { value: '=AVG(F1:F4)', align: 'right', bg: '#F8FAFC', italic: true }
        }
      },
      {
        id: 'sheet-2',
        name: 'Quick Guide Doc',
        type: 'doc',
        docBlocks: [
          { id: 'b1', type: 'h1', text: 'Welcome to FlexSheet Docs' },
          { id: 'b2', type: 'p', text: 'This workbook combines an auto-expanding, anti-squeeze spreadsheet with rich Docs — both as nested documents inside individual cells and as standalone Doc sheets like this tab.' },
          { id: 'b3', type: 'h2', text: 'Try These Features Right Now' },
          { id: 'b4', type: 'todo', text: 'Type a very long paragraph into any cell — watch it auto-wrap and expand smoothly without squeezing.', checked: true },
          { id: 'b5', type: 'todo', text: 'Type "/" in a cell to open the Slash Command menu (/bold, /doc, /sum, /date, /done).', checked: false },
          { id: 'b6', type: 'todo', text: 'Add unlimited rows or columns using the bottom/right buttons or by pressing Tab/Enter at the edge.', checked: false },
          { id: 'b7', type: 'todo', text: 'Click Share & Sync to generate a cross-device link or open two tabs to see live browser sync.', checked: false },
          { id: 'b8', type: 'quote', text: '100% Frontend. Zero backend servers. All your sheets, formatting, and embedded docs stay saved safely in your browser.' }
        ]
      }
    ]
  };
}

// ============================================================================
// SLASH COMMAND DEFINITIONS
// ============================================================================

const SLASH_COMMANDS = [
  { id: 'doc', cmd: '/doc', label: 'Attach / Open Nested Doc', desc: 'Write a full document inside this cell' },
  { id: 'bold', cmd: '/bold', label: 'Toggle Bold', desc: 'Make cell text bold' },
  { id: 'italic', cmd: '/italic', label: 'Toggle Italic', desc: 'Make cell text italic' },
  { id: 'strike', cmd: '/strike', label: 'Toggle Strikethrough', desc: 'Strike through cell text' },
  { id: 'clear', cmd: '/clear', label: 'Clear Cell', desc: 'Reset cell value and formatting' },
  { id: 'sum', cmd: '/sum', label: 'Column SUM Formula', desc: 'Sum numeric cells above in this column' },
  { id: 'avg', cmd: '/avg', label: 'Column AVG Formula', desc: 'Average numeric cells above in this column' },
  { id: 'count', cmd: '/count', label: 'Column COUNT Formula', desc: 'Count numeric cells above in this column' },
  { id: 'min', cmd: '/min', label: 'Column MIN Formula', desc: 'Minimum value above in this column' },
  { id: 'max', cmd: '/max', label: 'Column MAX Formula', desc: 'Maximum value above in this column' },
  { id: 'date', cmd: '/date', label: 'Insert Today’s Date', desc: 'Insert formatted current date' },
  { id: 'time', cmd: '/time', label: 'Insert Current Time', desc: 'Insert current HH:MM time' },
  { id: 'done', cmd: '/done', label: 'Status: Done', desc: 'Green ✓ Done badge' },
  { id: 'progress', cmd: '/progress', label: 'Status: In Progress', desc: 'Amber ⏳ In Progress badge' },
  { id: 'blocked', cmd: '/blocked', label: 'Status: Blocked', desc: 'Rose ⛔ Blocked badge' },
  { id: 'row', cmd: '/row', label: 'Insert Row Below', desc: 'Add a new row right below' },
  { id: 'col', cmd: '/col', label: 'Insert Column Right', desc: 'Add a new column to the right' }
];

const BG_PALETTE = [
  { label: 'None', value: '' },
  { label: 'Indigo Tint', value: '#EEF2FF' },
  { label: 'Emerald Tint', value: '#DCFCE7' },
  { label: 'Amber Tint', value: '#FEF3C7' },
  { label: 'Rose Tint', value: '#FFE4E6' },
  { label: 'Sky Tint', value: '#E0F2FE' },
  { label: 'Slate Tint', value: '#F1F5F9' },
  { label: 'Purple Tint', value: '#F3E8FF' }
];

const TEXT_PALETTE = [
  { label: 'Default', value: '' },
  { label: 'Slate', value: '#334155' },
  { label: 'Indigo', value: '#3730A3' },
  { label: 'Green', value: '#166534' },
  { label: 'Amber', value: '#92400E' },
  { label: 'Red', value: '#991B1B' },
  { label: 'Blue', value: '#1E40AF' },
  { label: 'Purple', value: '#6B21A8' }
];

const DARK_BG_MAP = {
  '#EEF2FF': '#1E1B4B',
  '#DCFCE7': '#052E16',
  '#FEF3C7': '#451A03',
  '#FFE4E6': '#4C0519',
  '#E0F2FE': '#082F49',
  '#F1F5F9': '#1E293B',
  '#F3E8FF': '#3B0764'
};

const DARK_TEXT_MAP = {
  '#334155': '#CBD5E1',
  '#3730A3': '#A5B4FC',
  '#166534': '#86EFAC',
  '#92400E': '#FCD34D',
  '#991B1B': '#FCA5A5',
  '#1E40AF': '#93C5FD',
  '#6B21A8': '#D8B4FE'
};

// ============================================================================
// AUTO-EXPANDING CELL COMPONENT (Never Squeezes!)
// ============================================================================

function AutoExpandCell({
  r, c, cell, displayValue, isSelected, isEditing, density, darkMode,
  onSelect, onStartEdit, onChange, onKeyDown, onOpenDoc
}) {
  const taRef = useRef(null);

  useEffect(() => {
    if (isEditing && taRef.current) {
      taRef.current.focus();
      taRef.current.style.height = 'auto';
      taRef.current.style.height = `${Math.max(32, taRef.current.scrollHeight)}px`;
    }
  }, [isEditing, cell?.value]);

  const padClass = density === 'compact' ? 'px-2 py-1.5' : density === 'spacious' ? 'px-3.5 py-3' : 'px-2.5 py-2';
  const sizeClass = cell?.fontSize === 'lg' ? 'text-base' : cell?.fontSize === 'sm' ? 'text-xs' : 'text-sm';
  const alignClass = cell?.align === 'center' ? 'text-center' : cell?.align === 'right' ? 'text-right' : 'text-left';

  const resolvedColor = cell?.color
    ? (darkMode ? (DARK_TEXT_MAP[cell.color] || cell.color) : cell.color)
    : (darkMode ? '#F1F5F9' : '#0F172A');

  const resolvedBg = cell?.bg
    ? (darkMode ? (DARK_BG_MAP[cell.bg] || cell.bg) : cell.bg)
    : (isSelected ? (darkMode ? '#1E293B' : '#F8FAFC') : (darkMode ? '#0F172A' : '#FFFFFF'));

  const textStyle = {
    fontWeight: cell?.bold ? 700 : 400,
    fontStyle: cell?.italic ? 'italic' : 'normal',
    textDecoration: [cell?.underline ? 'underline' : '', cell?.strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
    color: resolvedColor
  };

  

  return (
    <td
      onClick={() => onSelect(r, c)}
      onDoubleClick={() => onStartEdit(r, c)}
      style={{ backgroundColor: resolvedBg }}
      className={`border border-slate-200 dark:border-slate-700/80 align-top transition-all duration-150 relative group ${
        isSelected ? 'ring-2 ring-indigo-500 ring-inset shadow-[inset_0_0_12px_rgba(99,102,241,0.12)] z-10' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
      }`}
    >
      <div className={`${padClass} min-h-[38px] flex flex-col justify-between gap-1`}>
        {isEditing ? (
          <textarea
            ref={taRef}
            rows={1}
            value={cell?.value ?? ''}
            onChange={(e) => {
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.max(32, e.target.scrollHeight)}px`;
              onChange(r, c, e.target.value);
            }}
            onKeyDown={(e) => onKeyDown(e, r, c)}
            style={textStyle}
            placeholder="Type text, =SUM(...), or /"
            className={`w-full bg-transparent outline-none resize-none overflow-hidden leading-relaxed whitespace-pre-wrap break-words ${sizeClass} ${alignClass}`}
          />
        ) : (
          <div
            style={textStyle}
            className={`w-full leading-relaxed whitespace-pre-wrap break-words min-h-[22px] cursor-text ${sizeClass} ${alignClass}`}
          >
            {formatCellDisplay(displayValue, cell?.numFormat) || <span className="text-transparent select-none">.</span>}
          </div>
        )}

        {/* Nested Doc Badge inside Cell */}
        {cell?.docContent ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDoc(r, c);
            }}
            className="self-start inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/70 dark:hover:bg-indigo-900/80 dark:text-indigo-300 dark:border-indigo-800 text-[11px] font-medium transition-colors"
            title="Open nested document in this cell"
          >
            <FileText className="w-3 h-3 shrink-0" />
            <span className="truncate max-w-[140px]">{cell.docTitle || 'Attached Doc'}</span>
          </button>
        ) : isSelected && !isEditing ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDoc(r, c);
            }}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 self-end inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 transition-opacity"
            title="Attach a Doc inside this cell"
          >
            <FileText className="w-3 h-3" />
            <span>+ Doc</span>
          </button>
        ) : null}
      </div>
    </td>
  );
}

// ============================================================================
// MAIN APPLICATION
// ============================================================================

export default function App() {
  const [workbook, setWorkbook] = useState(() => {
    // 1. Check URL hash for shared workbook first
    try {
      if (typeof window !== 'undefined' && window.location.hash.startsWith('#flexsheet=')) {
        const decoded = decodeCodeToWorkbook(window.location.hash);
        if (decoded) return decoded;
      }
    } catch {
      // Fallback to localStorage
    }
    // 2. Check localStorage
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return createBlankWorkbook();
  });

  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [selected, setSelected] = useState({ r: 0, c: 0 });
  const [copiedCell, setCopiedCell] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [autoArrange, setAutoArrange] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || '{}');
      return typeof saved.autoArrange === 'boolean' ? saved.autoArrange : true;
    } catch {
      return true;
    }
  });
  const [density, setDensity] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || '{}');
      return ['compact', 'comfortable', 'spacious'].includes(saved.density) ? saved.density : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [saveStatus, setSaveStatus] = useState('Saved in Browser');
  const [liveSyncCount, setLiveSyncCount] = useState(0);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem(DARK_MODE_STORAGE_KEY);
      if (saved !== null) return saved === 'true';
      if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(DARK_MODE_STORAGE_KEY, String(darkMode));
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  // Modals & Drawers
  const [toast, setToast] = useState(null);
  const [docDrawerCell, setDocDrawerCell] = useState(null); // { r, c }
  const [showExportModal, setShowExportModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareTab, setShareTab] = useState('share'); // 'share' | 'import'
  const [importCodeInput, setImportCodeInput] = useState('');
  const [activeShareId, setActiveShareId] = useState(() => {
    if (typeof window !== 'undefined') {
      return extractShortShareId(window.location.hash) || '';
    }
    return '';
  });
  const [compressedShareCode, setCompressedShareCode] = useState('');
  const [shareApiAvailable, setShareApiAvailable] = useState(true);
  const [isGeneratingShare, setIsGeneratingShare] = useState(false);
  const lastRemoteUpdatedAt = useRef(0);
  const ignoreNextRemotePush = useRef(false);
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [showTextPicker, setShowTextPicker] = useState(false);
  const [editingSheetId, setEditingSheetId] = useState(null);
  const [editingSheetName, setEditingSheetName] = useState('');
  const [editingColIdx, setEditingColIdx] = useState(null);
  const [editingColName, setEditingColName] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [showHomeHub, setShowHomeHub] = useState(() => {
    if (typeof window !== 'undefined') {
      const h = window.location.hash || '';
      if (h.startsWith('#f=') || h.startsWith('#s=') || h.startsWith('#flexsheet=')) {
        return false;
      }
    }
    return true;
  });

  const channelRef = useRef(null);
  const ignoreNextBroadcast = useRef(false);
  const toastTimer = useRef(null);

  const showToast = useCallback((msg, tone = 'indigo') => {
    setToast({ msg, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ autoArrange, density }));
    } catch {
      // Ignore storage errors
    }
  }, [autoArrange, density]);

  const workbookRef = useRef(workbook);
  workbookRef.current = workbook;

  // Flush pending workbook save immediately on tab close / refresh
  useEffect(() => {
    const flushSave = () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(workbookRef.current));
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener('beforeunload', flushSave);
    window.addEventListener('pagehide', flushSave);
    return () => {
      window.removeEventListener('beforeunload', flushSave);
      window.removeEventListener('pagehide', flushSave);
    };
  }, []);

  // Persist to localStorage & broadcast live to other tabs
  useEffect(() => {
    setSaveStatus('Saving...');
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(workbook));
        setSaveStatus('Saved in Browser');
      } catch {
        setSaveStatus('In-Memory Mode');
      }
      if (!ignoreNextBroadcast.current && channelRef.current) {
        try {
          channelRef.current.postMessage({ type: 'SYNC_WB', workbook });
        } catch {
          // Ignore broadcast error
        }
      }
      ignoreNextBroadcast.current = false;
    }, 180);
    

  return () => clearTimeout(t);
  }, [workbook]);

  // Setup BroadcastChannel + storage listener for Live Cross-Tab Sync
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        channelRef.current = ch;
        ch.onmessage = (ev) => {
          if (ev.data?.type === 'SYNC_WB' && ev.data.workbook) {
            ignoreNextBroadcast.current = true;
            setWorkbook(ev.data.workbook);
            setLiveSyncCount((n) => n + 1);
          }
        };
      } catch {
        // Ignore if blocked
      }
    }
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          ignoreNextBroadcast.current = true;
          setWorkbook(JSON.parse(e.newValue));
          setLiveSyncCount((n) => n + 1);
        } catch {
          // Ignore parse error
        }
      }
    };
    window.addEventListener('storage', onStorage);
    

  return () => {
      window.removeEventListener('storage', onStorage);
      if (channelRef.current) channelRef.current.close();
    };
  }, []);

  const activeSheet = useMemo(
    () => workbook.sheets.find((s) => s.id === workbook.activeSheetId) || workbook.sheets[0],
    [workbook]
  );

  // Mutation helper with Undo/Redo
  const commitWorkbook = useCallback((updater) => {
    setWorkbook((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next === prev) return prev;
      setHistory((h) => [...h.slice(-29), prev]);
      setFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setWorkbook((curr) => {
        setFuture((f) => [curr, ...f.slice(0, 29)]);
        return previous;
      });
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setWorkbook((curr) => {
        setHistory((h) => [...h.slice(-29), curr]);
        return next;
      });
      return f.slice(1);
    });
  }, []);

  const updateActiveSheet = useCallback((sheetUpdater) => {
    commitWorkbook((prev) => ({
      ...prev,
      sheets: prev.sheets.map((s) => (s.id === prev.activeSheetId ? sheetUpdater(s) : s))
    }));
  }, [commitWorkbook]);

  // Cell updates
  const updateCell = useCallback((r, c, patch) => {
    updateActiveSheet((sheet) => {
      if (sheet.type !== 'grid') return sheet;
      const key = cellKey(r, c);
      const existing = sheet.cells[key] || { value: '' };
      return {
        ...sheet,
        cells: {
          ...sheet.cells,
          [key]: { ...existing, ...patch }
        }
      };
    });
  }, [updateActiveSheet]);

  const activeCell = activeSheet?.type === 'grid'
    ? (activeSheet.cells[cellKey(selected.r, selected.c)] || { value: '' })
    : null;

  // Slash command detection when editing
  const activeVal = activeCell?.value ?? '';
  const slashQuery = isEditing && activeVal.startsWith('/') ? activeVal.toLowerCase() : null;
  const filteredSlashCommands = useMemo(() => {
    if (slashQuery === null) return [];
    return SLASH_COMMANDS.filter(
      (item) => item.cmd.includes(slashQuery) || item.label.toLowerCase().includes(slashQuery.slice(1))
    );
  }, [slashQuery]);

  const executeSlashCommand = useCallback((cmdId, r, c) => {
    if (cmdId === 'doc') {
      updateCell(r, c, { value: '' });
      setIsEditing(false);
      setDocDrawerCell({ r, c });
      return;
    }
    if (cmdId === 'bold') {
      updateCell(r, c, { value: '', bold: !activeCell?.bold });
      return;
    }
    if (cmdId === 'italic') {
      updateCell(r, c, { value: '', italic: !activeCell?.italic });
      return;
    }
    if (cmdId === 'strike') {
      updateCell(r, c, { value: '', strike: !activeCell?.strike });
      return;
    }
    if (cmdId === 'clear') {
      updateCell(r, c, { value: '', bold: false, italic: false, underline: false, strike: false, bg: '', color: '', align: 'left', numFormat: '' });
      setIsEditing(false);
      return;
    }
    if (cmdId === 'date') {
      const today = new Date().toISOString().slice(0, 10);
      updateCell(r, c, { value: today });
      setIsEditing(false);
      return;
    }
    if (cmdId === 'time') {
      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      updateCell(r, c, { value: nowTime });
      setIsEditing(false);
      return;
    }
    if (cmdId === 'done') {
      updateCell(r, c, { value: '✓ Done', bold: true, bg: '#DCFCE7', color: '#166534', align: 'center' });
      setIsEditing(false);
      return;
    }
    if (cmdId === 'progress') {
      updateCell(r, c, { value: '⏳ In Progress', bold: true, bg: '#FEF3C7', color: '#92400E', align: 'center' });
      setIsEditing(false);
      return;
    }
    if (cmdId === 'blocked') {
      updateCell(r, c, { value: '⛔ Blocked', bold: true, bg: '#FFE4E6', color: '#991B1B', align: 'center' });
      setIsEditing(false);
      return;
    }
    if (cmdId === 'sum' || cmdId === 'avg' || cmdId === 'count' || cmdId === 'min' || cmdId === 'max') {
      const colL = colIndexToLetter(c);
      const endRow = Math.max(1, r);
      const formula = `=${cmdId.toUpperCase()}(${colL}1:${colL}${endRow})`;
      updateCell(r, c, { value: formula, bold: true, align: 'right' });
      setIsEditing(false);
      return;
    }
    if (cmdId === 'row') {
      updateCell(r, c, { value: '' });
      setIsEditing(false);
      insertRowAt(r + 1);
      return;
    }
    if (cmdId === 'col') {
      updateCell(r, c, { value: '' });
      setIsEditing(false);
      addColumns(1);
    }
  }, [activeCell, updateCell]);

  // Unlimited Row & Column operations
  const addRows = useCallback((count = 1) => {
    updateActiveSheet((sheet) => {
      if (sheet.type !== 'grid') return sheet;
      return { ...sheet, rowCount: sheet.rowCount + count };
    });
    showToast(`Added ${count} ${count === 1 ? 'row' : 'rows'}`);
  }, [updateActiveSheet, showToast]);

  const addColumns = useCallback((count = 1) => {
    updateActiveSheet((sheet) => {
      if (sheet.type !== 'grid') return sheet;
      return { ...sheet, colCount: sheet.colCount + count };
    });
    showToast(`Added ${count} ${count === 1 ? 'column' : 'columns'}`);
  }, [updateActiveSheet, showToast]);

  const insertRowAt = useCallback((targetRow) => {
    updateActiveSheet((sheet) => {
      if (sheet.type !== 'grid') return sheet;
      const nextCells = {};
      Object.entries(sheet.cells).forEach(([k, v]) => {
        const [rr, cc] = k.split(',').map(Number);
        if (rr >= targetRow) nextCells[cellKey(rr + 1, cc)] = v;
        else nextCells[k] = v;
      });
      return { ...sheet, rowCount: sheet.rowCount + 1, cells: nextCells };
    });
  }, [updateActiveSheet]);

  const deleteRow = useCallback((targetRow) => {
    updateActiveSheet((sheet) => {
      if (sheet.type !== 'grid' || sheet.rowCount <= 1) return sheet;
      const nextCells = {};
      Object.entries(sheet.cells).forEach(([k, v]) => {
        const [rr, cc] = k.split(',').map(Number);
        if (rr < targetRow) nextCells[k] = v;
        else if (rr > targetRow) nextCells[cellKey(rr - 1, cc)] = v;
      });
      return { ...sheet, rowCount: sheet.rowCount - 1, cells: nextCells };
    });
    setSelected((prev) => ({ r: Math.max(0, prev.r - (prev.r >= targetRow ? 1 : 0)), c: prev.c }));
  }, [updateActiveSheet]);

  const deleteColumn = useCallback((targetCol) => {
    updateActiveSheet((sheet) => {
      if (sheet.type !== 'grid' || sheet.colCount <= 1) return sheet;
      const nextCells = {};
      Object.entries(sheet.cells).forEach(([k, v]) => {
        const [rr, cc] = k.split(',').map(Number);
        if (cc < targetCol) nextCells[k] = v;
        else if (cc > targetCol) nextCells[cellKey(rr, cc - 1)] = v;
      });
      const nextHeaders = {};
      Object.entries(sheet.colHeaders || {}).forEach(([k, v]) => {
        const cc = Number(k);
        if (cc < targetCol) nextHeaders[cc] = v;
        else if (cc > targetCol) nextHeaders[cc - 1] = v;
      });
      return { ...sheet, colCount: sheet.colCount - 1, cells: nextCells, colHeaders: nextHeaders };
    });
    setSelected((prev) => ({ r: prev.r, c: Math.max(0, prev.c - (prev.c >= targetCol ? 1 : 0)) }));
  }, [updateActiveSheet]);

  const sortByColumn = useCallback((colIdx) => {
    updateActiveSheet((sheet) => {
      if (sheet.type !== 'grid') return sheet;
      // Find rows that have data
      const rowsData = [];
      for (let r = 0; r < sheet.rowCount; r++) {
        const rowCells = {};
        let hasAny = false;
        for (let c = 0; c < sheet.colCount; c++) {
          const cell = sheet.cells[cellKey(r, c)];
          if (cell) {
            rowCells[c] = cell;
            if (cell.value?.trim() || cell.docContent) hasAny = true;
          }
        }
        if (hasAny) {
          const sortVal = evaluateCellValue(rowCells[colIdx]?.value ?? '', sheet.cells);
          rowsData.push({ sortVal, rowCells });
        }
      }
      rowsData.sort((a, b) => {
        const na = parseFloat(a.sortVal);
        const nb = parseFloat(b.sortVal);
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        return String(a.sortVal).localeCompare(String(b.sortVal));
      });
      const nextCells = {};
      rowsData.forEach((item, newR) => {
        Object.entries(item.rowCells).forEach(([c, cell]) => {
          nextCells[cellKey(newR, Number(c))] = cell;
        });
      });
      return { ...sheet, cells: nextCells };
    });
    showToast(`Sorted column ${colIndexToLetter(colIdx)} ascending`);
  }, [updateActiveSheet, showToast]);

  // Auto-Arrange Column Widths (Anti-Squeeze calculation)
  const computedColWidths = useMemo(() => {
    if (!activeSheet || activeSheet.type !== 'grid') return [];
    const widths = [];
    for (let c = 0; c < activeSheet.colCount; c++) {
      if (!autoArrange && activeSheet.colWidths?.[c]) {
        widths.push(activeSheet.colWidths[c]);
        continue;
      }
      let maxLen = (activeSheet.colHeaders?.[c] || colIndexToLetter(c)).length;
      for (let r = 0; r < activeSheet.rowCount; r++) {
        const val = evaluateCellValue(activeSheet.cells[cellKey(r, c)]?.value ?? '', activeSheet.cells);
        const longestLine = Math.max(...String(val).split('\n').map((l) => l.length), 0);
        if (longestLine > maxLen) maxLen = longestLine;
      }
      // Smart comfortable width: min 140px, grows gracefully up to 360px for long text so it wraps cleanly without squeezing!
      const px = Math.min(360, Math.max(140, Math.round(maxLen * 7.8 + 40)));
      widths.push(px);
    }
    return widths;
  }, [activeSheet, autoArrange]);

  // Keyboard navigation & shortcuts
  const handleCellKeyDown = useCallback((e, r, c) => {
    if (filteredSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = filteredSlashCommands[slashIndex] || filteredSlashCommands[0];
        if (chosen) executeSlashCommand(chosen.id, r, c);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsEditing(false);
        return;
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      setIsEditing(false);
      const nextC = e.shiftKey ? Math.max(0, c - 1) : c + 1;
      if (!e.shiftKey && nextC >= activeSheet.colCount) {
        addColumns(1);
      }
      setSelected({ r, c: nextC });
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      setIsEditing(false);
      const nextR = r + 1;
      if (nextR >= activeSheet.rowCount) {
        addRows(1);
      }
      setSelected({ r: nextR, c });
    } else if (e.key === 'Escape') {
      setIsEditing(false);
    }
  }, [filteredSlashCommands, slashIndex, executeSlashCommand, activeSheet, addColumns, addRows]);

  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (!isEditing && !docDrawerCell) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        if (!isEditing && !docDrawerCell) {
          e.preventDefault();
          handleRedo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b' && activeSheet?.type === 'grid' && !docDrawerCell) {
        e.preventDefault();
        updateCell(selected.r, selected.c, { bold: !activeCell?.bold });
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i' && activeSheet?.type === 'grid' && !docDrawerCell) {
        e.preventDefault();
        updateCell(selected.r, selected.c, { italic: !activeCell?.italic });
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u' && activeSheet?.type === 'grid' && !docDrawerCell) {
        e.preventDefault();
        updateCell(selected.r, selected.c, { underline: !activeCell?.underline });
      } else if (
        activeSheet?.type === 'grid' &&
        !isEditing &&
        !docDrawerCell &&
        !showExportModal &&
        !showShareModal &&
        !confirmResetOpen &&
        !showHomeHub
      ) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;

        const keyLower = e.key.toLowerCase();
        if ((e.metaKey || e.ctrlKey) && keyLower === 'c') {
          e.preventDefault();
          const cur = activeSheet.cells[cellKey(selected.r, selected.c)] || { value: '' };
          setCopiedCell({ ...cur });
          safeCopyToClipboard(evaluateCellValue(cur.value ?? '', activeSheet.cells));
          showToast(`Copied ${colIndexToLetter(selected.c)}${selected.r + 1}`);
        } else if ((e.metaKey || e.ctrlKey) && keyLower === 'x') {
          e.preventDefault();
          const cur = activeSheet.cells[cellKey(selected.r, selected.c)] || { value: '' };
          setCopiedCell({ ...cur });
          safeCopyToClipboard(evaluateCellValue(cur.value ?? '', activeSheet.cells));
          updateCell(selected.r, selected.c, { value: '' });
          showToast(`Cut ${colIndexToLetter(selected.c)}${selected.r + 1}`);
        } else if ((e.metaKey || e.ctrlKey) && keyLower === 'v') {
          e.preventDefault();
          const pasteTsv = (text) => {
            if (text && (text.includes('\t') || text.includes('\n'))) {
              const rows = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
              if (rows.length > 0 && rows[rows.length - 1] === '') rows.pop();
              updateActiveSheet((sheet) => {
                if (sheet.type !== 'grid') return sheet;
                const nextCells = { ...sheet.cells };
                let maxR = sheet.rowCount;
                let maxC = sheet.colCount;
                rows.forEach((rowStr, dr) => {
                  const cols = rowStr.split('\t');
                  cols.forEach((val, dc) => {
                    const rr = selected.r + dr;
                    const cc = selected.c + dc;
                    if (rr + 1 > maxR) maxR = rr + 1;
                    if (cc + 1 > maxC) maxC = cc + 1;
                    const k = cellKey(rr, cc);
                    nextCells[k] = { ...(nextCells[k] || {}), value: val };
                  });
                });
                return { ...sheet, rowCount: maxR, colCount: maxC, cells: nextCells };
              });
              showToast(`Pasted ${rows.length} row(s)`);
              return true;
            }
            return false;
          };

          if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then((clipText) => {
              if (!pasteTsv(clipText)) {
                if (copiedCell) {
                  updateCell(selected.r, selected.c, { ...copiedCell });
                } else if (clipText) {
                  updateCell(selected.r, selected.c, { value: clipText });
                }
              }
            }).catch(() => {
              if (copiedCell) updateCell(selected.r, selected.c, { ...copiedCell });
            });
          } else if (copiedCell) {
            updateCell(selected.r, selected.c, { ...copiedCell });
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelected((p) => ({ r: Math.max(0, p.r - 1), c: p.c }));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelected((p) => ({ r: Math.min(activeSheet.rowCount - 1, p.r + 1), c: p.c }));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setSelected((p) => ({ r: p.r, c: Math.max(0, p.c - 1) }));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setSelected((p) => ({ r: p.r, c: Math.min(activeSheet.colCount - 1, p.c + 1) }));
        } else if (e.key === 'Tab') {
          e.preventDefault();
          const nextC = e.shiftKey ? Math.max(0, selected.c - 1) : selected.c + 1;
          if (!e.shiftKey && nextC >= activeSheet.colCount) addColumns(1);
          setSelected({ r: selected.r, c: nextC });
        } else if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault();
          setIsEditing(true);
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          updateCell(selected.r, selected.c, { value: '' });
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          updateCell(selected.r, selected.c, { value: e.key });
          setIsEditing(true);
        }
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    

  return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [isEditing, docDrawerCell, handleUndo, handleRedo, activeSheet, selected, activeCell, updateCell]);

  // Sheet tab management
  const addNewSheet = (type) => {
    const id = `sheet-${Date.now()}`;
    const count = workbook.sheets.length + 1;
    const newSheet = type === 'doc'
      ? {
          id,
          name: `Doc ${count}`,
          type: 'doc',
          docBlocks: [
            { id: `blk-${Date.now()}`, type: 'h1', text: `Untitled Document ${count}` },
            { id: `blk-${Date.now() + 1}`, type: 'p', text: 'Start typing your document here. Add headings, checklists, quotes, or switch back to any FlexGrid sheet tab below.' }
          ]
        }
      : {
          id,
          name: `Sheet ${count}`,
          type: 'grid',
          rowCount: 10,
          colCount: 6,
          colHeaders: {},
          colWidths: {},
          cells: {}
        };
    commitWorkbook((prev) => ({
      ...prev,
      activeSheetId: id,
      sheets: [...prev.sheets, newSheet]
    }));
    setSelected({ r: 0, c: 0 });
    setIsEditing(false);
    showToast(`Created new ${type === 'doc' ? 'Doc' : 'FlexGrid'} tab`);
  };

  const deleteSheet = (id) => {
    if (workbook.sheets.length <= 1) {
      showToast('Keep at least one sheet in the workbook', 'amber');
      return;
    }
    commitWorkbook((prev) => {
      const remaining = prev.sheets.filter((s) => s.id !== id);
      return {
        ...prev,
        activeSheetId: prev.activeSheetId === id ? remaining[0].id : prev.activeSheetId,
        sheets: remaining
      };
    });
  };

  // Mix & Remix: Convert Excel Grid -> Doc Tab, Doc Tab -> Excel Grid, or Duplicate Tab
  const remixSheetToDoc = () => {
    if (!activeSheet || activeSheet.type !== 'grid') return;
    const now = Date.now();
    let seq = 0;
    const nextId = () => `blk-${now}-${seq++}`;
    const blocks = [{ id: nextId(), type: 'h1', text: activeSheet.name }];

    for (let r = 0; r < activeSheet.rowCount; r++) {
      const rowItems = [];
      const rowDocs = [];
      for (let c = 0; c < activeSheet.colCount; c++) {
        const cell = activeSheet.cells[cellKey(r, c)];
        const val = evaluateCellValue(cell?.value ?? '', activeSheet.cells).trim();
        const header = activeSheet.colHeaders?.[c] || colIndexToLetter(c);
        if (val) rowItems.push({ header, val });
        if (cell?.docContent) {
          rowDocs.push({ title: cell.docTitle || `${header} Notes`, content: cell.docContent });
        }
      }
      if (rowItems.length === 0 && rowDocs.length === 0) continue;

      const titleItem = rowItems[0];
      blocks.push({
        id: nextId(),
        type: 'h2',
        text: titleItem ? titleItem.val : `Row ${r + 1}`
      });

      const rest = titleItem ? rowItems.slice(1) : rowItems;
      for (const it of rest) {
        const lower = it.val.toLowerCase();
        if (it.val.includes('✓ Done') || it.val.includes('⏳') || it.val.includes('⛔')) {
          blocks.push({
            id: nextId(),
            type: 'todo',
            checked: lower.includes('done'),
            text: `${it.header}: ${it.val}`
          });
        } else {
          blocks.push({
            id: nextId(),
            type: 'bullet',
            text: `${it.header}: ${it.val}`
          });
        }
      }
      for (const doc of rowDocs) {
        blocks.push({
          id: nextId(),
          type: 'callout',
          text: `${doc.title}\n${doc.content}`
        });
      }
      blocks.push({ id: nextId(), type: 'divider', text: '' });
    }

    if (blocks.length === 1) {
      blocks.push({ id: nextId(), type: 'p', text: 'Write your document notes here...' });
    }

    const newId = `sheet-${now}`;
    commitWorkbook((prev) => ({
      ...prev,
      activeSheetId: newId,
      sheets: [
        ...prev.sheets,
        { id: newId, name: `${activeSheet.name} (Doc)`, type: 'doc', docBlocks: blocks }
      ]
    }));
    showToast(`Remixed "${activeSheet.name}" into a Doc tab!`);
  };

  const remixDocToSheet = () => {
    if (!activeSheet || activeSheet.type !== 'doc') return;
    const blocks = (activeSheet.docBlocks || []).filter((b) => b.type !== 'divider');
    const cells = {};
    blocks.forEach((b, r) => {
      const typeLabel =
        b.type === 'h1' ? 'Heading 1' :
        b.type === 'h2' ? 'Heading 2' :
        b.type === 'todo' ? 'Checklist' :
        b.type === 'bullet' ? 'Bullet' :
        b.type === 'code' ? 'Code' :
        b.type === 'callout' ? 'Callout' :
        b.type === 'quote' ? 'Quote' : 'Note';
      cells[cellKey(r, 0)] = {
        value: typeLabel,
        bold: b.type === 'h1' || b.type === 'h2',
        bg: b.type === 'h1' ? '#EEF2FF' : b.type === 'callout' ? '#FEF3C7' : ''
      };
      cells[cellKey(r, 1)] = {
        value: b.text || '',
        bold: b.type === 'h1' || b.type === 'h2',
        italic: b.type === 'quote'
      };
      if (b.type === 'todo') {
        cells[cellKey(r, 2)] = {
          value: b.checked ? '✓ Done' : '⏳ To Do',
          bold: true,
          align: 'center',
          bg: b.checked ? '#DCFCE7' : '#FEF3C7',
          color: b.checked ? '#166534' : '#92400E'
        };
      }
    });

    const newId = `sheet-${Date.now()}`;
    commitWorkbook((prev) => ({
      ...prev,
      activeSheetId: newId,
      sheets: [
        ...prev.sheets,
        {
          id: newId,
          name: `${activeSheet.name} (Excel)`,
          type: 'grid',
          rowCount: Math.max(10, blocks.length + 3),
          colCount: 5,
          colHeaders: { 0: 'Type', 1: 'Content', 2: 'Status', 3: 'Owner', 4: 'Notes' },
          colWidths: {},
          cells
        }
      ]
    }));
    setSelected({ r: 0, c: 0 });
    setIsEditing(false);
    showToast(`Remixed "${activeSheet.name}" into an Excel sheet!`);
  };

  const duplicateActiveSheet = () => {
    if (!activeSheet) return;
    const newId = `sheet-${Date.now()}`;
    const cloned = JSON.parse(JSON.stringify(activeSheet));
    cloned.id = newId;
    cloned.name = `${activeSheet.name} (Remix)`;
    commitWorkbook((prev) => ({
      ...prev,
      activeSheetId: newId,
      sheets: [...prev.sheets, cloned]
    }));
    showToast(`Duplicated "${activeSheet.name}" for remixing!`);
  };

  // Doc Sheet Block helpers
  const updateDocBlock = (blockId, patch) => {
    updateActiveSheet((sheet) => ({
      ...sheet,
      docBlocks: (sheet.docBlocks || []).map((b) => (b.id === blockId ? { ...b, ...patch } : b))
    }));
  };

  const moveDocBlock = (blockId, direction) => {
    updateActiveSheet((sheet) => {
      const blocks = [...(sheet.docBlocks || [])];
      const idx = blocks.findIndex((b) => b.id === blockId);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= blocks.length) return sheet;
      [blocks[idx], blocks[target]] = [blocks[target], blocks[idx]];
      return { ...sheet, docBlocks: blocks };
    });
  };

  const insertDocBlockAfter = (blockId, type = 'p') => {
    updateActiveSheet((sheet) => {
      const blocks = [...(sheet.docBlocks || [])];
      const idx = blocks.findIndex((b) => b.id === blockId);
      const newBlk = { id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type, text: '', checked: false };
      if (idx === -1) blocks.push(newBlk);
      else blocks.splice(idx + 1, 0, newBlk);
      return { ...sheet, docBlocks: blocks };
    });
  };

  const promoteCellDocToTab = () => {
    if (!docDrawerCell || !drawerCellData) return;
    const title = (drawerCellData.docTitle || `${colIndexToLetter(docDrawerCell.c)}${docDrawerCell.r + 1} Doc`).trim();
    const lines = (drawerCellData.docContent || '').split('\n');
    const now = Date.now();
    const blocks = [{ id: `blk-${now}-0`, type: 'h1', text: title }];
    lines.forEach((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const id = `blk-${now}-${i + 1}`;
      if (trimmed.startsWith('- [x] ') || trimmed.startsWith('- [X] ')) {
        blocks.push({ id, type: 'todo', checked: true, text: trimmed.slice(6) });
      } else if (trimmed.startsWith('- [ ] ')) {
        blocks.push({ id, type: 'todo', checked: false, text: trimmed.slice(6) });
      } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        blocks.push({ id, type: 'bullet', text: trimmed.slice(2) });
      } else if (trimmed.startsWith('> ')) {
        blocks.push({ id, type: 'quote', text: trimmed.slice(2) });
      } else if (trimmed.startsWith('## ')) {
        blocks.push({ id, type: 'h2', text: trimmed.slice(3) });
      } else if (trimmed.startsWith('# ')) {
        blocks.push({ id, type: 'h1', text: trimmed.slice(2) });
      } else {
        blocks.push({ id, type: 'p', text: line });
      }
    });
    const newId = `sheet-${now}`;
    commitWorkbook((prev) => ({
      ...prev,
      activeSheetId: newId,
      sheets: [...prev.sheets, { id: newId, name: title.slice(0, 24), type: 'doc', docBlocks: blocks }]
    }));
    setDocDrawerCell(null);
    showToast(`Promoted "${title}" to a Doc tab!`);
  };

  const addDocBlock = (type) => {
    const newBlock = {
      id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      text: '',
      checked: false
    };
    updateActiveSheet((sheet) => ({
      ...sheet,
      docBlocks: [...(sheet.docBlocks || []), newBlock]
    }));
  };

  const deleteDocBlock = (blockId) => {
    updateActiveSheet((sheet) => ({
      ...sheet,
      docBlocks: (sheet.docBlocks || []).filter((b) => b.id !== blockId)
    }));
  };

  // Export handlers
  const safeBaseName = (workbook.title || 'flexsheet').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'flexsheet';

  const handleExport = (fmt) => {
    if (fmt === 'excel') {
      triggerDownload(buildExcelXml(workbook), `${safeBaseName}.xls`, 'application/vnd.ms-excel');
      showToast('Downloaded Excel Workbook (.xls)');
    } else if (fmt === 'pdf') {
      triggerDownload(buildPdfBlob(workbook), `${safeBaseName}.pdf`, 'application/pdf');
      showToast('Downloaded PDF Document (.pdf)');
    } else if (fmt === 'csv') {
      triggerDownload(buildDelimited(activeSheet, ','), `${safeBaseName}-${activeSheet.name}.csv`, 'text/csv;charset=utf-8');
      showToast('Downloaded CSV (.csv)');
    } else if (fmt === 'tsv') {
      triggerDownload(buildDelimited(activeSheet, '\t'), `${safeBaseName}-${activeSheet.name}.tsv`, 'text/tab-separated-values;charset=utf-8');
      showToast('Downloaded TSV (.tsv)');
    } else if (fmt === 'md') {
      triggerDownload(buildMarkdown(workbook), `${safeBaseName}.md`, 'text/markdown;charset=utf-8');
      showToast('Downloaded Markdown (.md)');
    } else if (fmt === 'html') {
      triggerDownload(buildStandaloneHtml(workbook), `${safeBaseName}.html`, 'text/html;charset=utf-8');
      showToast('Downloaded Standalone HTML (.html)');
    } else if (fmt === 'json') {
      triggerDownload(JSON.stringify(workbook, null, 2), `${safeBaseName}.json`, 'application/json');
      showToast('Downloaded Full JSON Backup (.json)');
    } else if (fmt === 'print') {
      setShowExportModal(false);
      setTimeout(() => window.print(), 150);
    }
  };

  // File Import (JSON or CSV)
  const handleFileImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(text);
          if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
            commitWorkbook(parsed);
            setShowExportModal(false);
            showToast(`Imported "${parsed.title || file.name}"`);
            return;
          }
        }
        // Fallback: parse CSV/TSV into a new grid sheet
        const delim = file.name.endsWith('.tsv') ? '\t' : ',';
        const rows = text.split(/\r?\n/).filter((l) => l.trim() !== '');
        const cells = {};
        let maxCols = 4;
        rows.forEach((line, rIdx) => {
          const cols = line.split(delim).map((s) => s.replace(/^"|"$/g, '').replace(/""/g, '"'));
          if (cols.length > maxCols) maxCols = cols.length;
          cols.forEach((val, cIdx) => {
            cells[cellKey(rIdx, cIdx)] = { value: val, bold: rIdx === 0 };
          });
        });
        const newId = `sheet-${Date.now()}`;
        commitWorkbook((prev) => ({
          ...prev,
          activeSheetId: newId,
          sheets: [
            ...prev.sheets,
            {
              id: newId,
              name: file.name.replace(/\.[^.]+$/, '').slice(0, 24),
              type: 'grid',
              rowCount: Math.max(8, rows.length + 2),
              colCount: maxCols,
              colHeaders: {},
              colWidths: {},
              cells
            }
          ]
        }));
        setShowExportModal(false);
        showToast(`Imported ${file.name} as a new sheet`);
      } catch {
        showToast('Could not parse file. Try valid JSON or CSV.', 'rose');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Load shared workbook from URL hash (#s=<id> or #flexsheet=...) on mount & hashchange
  useEffect(() => {
    const loadFromHash = async () => {
      if (typeof window === 'undefined') return;
      const isJsonRes = (res) => res.ok && (res.headers.get('content-type') || '').includes('application/json');

      const hash = window.location.hash || '';
      const shortId = extractShortShareId(hash);
      if (shortId) {
        try {
          const res = await fetch(`/api/share/${encodeURIComponent(shortId)}`);
          if (isJsonRes(res)) {
            const data = await res.json();
            if (data?.workbook && Array.isArray(data.workbook.sheets)) {
              ignoreNextRemotePush.current = true;
              lastRemoteUpdatedAt.current = data.updatedAt || Date.now();
              setActiveShareId(shortId);
              setShareApiAvailable(true);
              setWorkbook(data.workbook);
              setShowHomeHub(false);
              showToast(`Connected to live shared sheet (${shortId})`);
              return;
            }
          }
        } catch {
          // Ignore network error
        }
      } else if (hash.startsWith('#f=') || hash.startsWith('#flexsheet=')) {
        try {
          const decoded = await decodeCodeToWorkbookAsync(hash);
          if (decoded) {
            setWorkbook(decoded);
            setShowHomeHub(false);
            showToast('Loaded shared workbook from link!');
          }
        } catch {
          // Ignore invalid hash
        }
      }
    };
    loadFromHash();
    window.addEventListener('hashchange', loadFromHash);
    

  return () => window.removeEventListener('hashchange', loadFromHash);
  }, [showToast]);

  // Generate Short Share ID (via /api/share) + Compressed fallback code when Share Modal opens
  useEffect(() => {
    if (!showShareModal) return;
    let cancelled = false;

    const prepareShare = async () => {
      setIsGeneratingShare(true);
      try {
        const res = await fetch(activeShareId ? `/api/share/${encodeURIComponent(activeShareId)}` : '/api/share', {
          method: activeShareId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: activeShareId || undefined, workbook })
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = await res.json();
          if (!cancelled && data?.id) {
            setActiveShareId(data.id);
            lastRemoteUpdatedAt.current = data.updatedAt || Date.now();
            setShareApiAvailable(true);
          }
        } else if (!cancelled) {
          setShareApiAvailable(false);
        }
      } catch {
        if (!cancelled) setShareApiAvailable(false);
      }

      try {
        const compressed = await encodeWorkbookCompressed(workbook);
        if (!cancelled) setCompressedShareCode(compressed);
      } catch {
        if (!cancelled) setCompressedShareCode('');
      } finally {
        if (!cancelled) setIsGeneratingShare(false);
      }
    };

    prepareShare();
    

  return () => { cancelled = true; };
  }, [showShareModal]);

  // Live Cross-Device Sync when connected to a Short Share Room (activeShareId)
  useEffect(() => {
    if (!activeShareId || !shareApiAvailable) return;
    if (ignoreNextRemotePush.current) {
      ignoreNextRemotePush.current = false;
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(activeShareId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ workbook })
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.updatedAt) lastRemoteUpdatedAt.current = data.updatedAt;
        }
      } catch {
        // Ignore network errors
      }
    }, 350);
    

  return () => clearTimeout(t);
  }, [workbook, activeShareId, shareApiAvailable]);

  useEffect(() => {
    if (!activeShareId || !shareApiAvailable) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(activeShareId)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.updatedAt && data.updatedAt > lastRemoteUpdatedAt.current && data?.workbook) {
          lastRemoteUpdatedAt.current = data.updatedAt;
          ignoreNextRemotePush.current = true;
          ignoreNextBroadcast.current = true;
          setWorkbook(data.workbook);
        }
      } catch {
        // Ignore poll error
      }
    }, 2500);
    

  return () => clearInterval(interval);
  }, [activeShareId, shareApiAvailable]);

  // Universal Share Link (Works anywhere in the world on any static host)
  const universalShareUrl = useMemo(() => {
    if (!compressedShareCode || typeof window === 'undefined') return '';
    const base = window.location.href.split('#')[0];
    return `${base}#f=${compressedShareCode}`;
  }, [compressedShareCode]);

  // Short Live Room Link (Works when hosted with /api/share backend)
  const liveRoomUrl = useMemo(() => {
    if (!shareApiAvailable || !activeShareId || typeof window === 'undefined') return '';
    const base = window.location.href.split('#')[0];
    return `${base}#s=${activeShareId}`;
  }, [shareApiAvailable, activeShareId]);

  const handleImportShareCode = async () => {
    const raw = importCodeInput.trim();
    if (!raw) return;
    const shortId = extractShortShareId(raw);
    if (shortId) {
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(shortId)}`);
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = await res.json();
          if (data?.workbook && Array.isArray(data.workbook.sheets)) {
            ignoreNextRemotePush.current = true;
            lastRemoteUpdatedAt.current = data.updatedAt || Date.now();
            setActiveShareId(shortId);
            setShareApiAvailable(true);
            setWorkbook(data.workbook);
            setImportCodeInput('');
            setShowShareModal(false);
            showToast(`Loaded live shared workbook (${shortId})!`);
            return;
          }
        }
      } catch {
        // Fall through to offline decode
      }
    }
    try {
      const decoded = await decodeCodeToWorkbookAsync(raw);
      commitWorkbook(decoded);
      setImportCodeInput('');
      setShowShareModal(false);
      showToast('Loaded shared workbook!');
    } catch {
      showToast('Invalid Share Link or Share Code', 'rose');
    }
  };

  // Filtered rows when searching
  const visibleRowIndices = useMemo(() => {
    if (!activeSheet || activeSheet.type !== 'grid') return [];
    const q = searchQuery.trim().toLowerCase();
    const indices = [];
    for (let r = 0; r < activeSheet.rowCount; r++) {
      if (!q) {
        indices.push(r);
        continue;
      }
      let match = false;
      for (let c = 0; c < activeSheet.colCount; c++) {
        const cell = activeSheet.cells[cellKey(r, c)];
        const v = evaluateCellValue(cell?.value ?? '', activeSheet.cells).toLowerCase();
        const d = `${cell?.docTitle || ''} ${cell?.docContent || ''}`.toLowerCase();
        if (v.includes(q) || d.includes(q)) {
          match = true;
          break;
        }
      }
      if (match) indices.push(r);
    }
    return indices;
  }, [activeSheet, searchQuery]);

  const drawerCellData = docDrawerCell && activeSheet?.type === 'grid'
    ? (activeSheet.cells[cellKey(docDrawerCell.r, docDrawerCell.c)] || { value: '' })
    : null;

  const activeColStats = useMemo(() => {
    if (!activeSheet || activeSheet.type !== 'grid') return null;
    let filled = 0;
    let numCount = 0;
    let sum = 0;
    for (let r = 0; r < activeSheet.rowCount; r++) {
      const raw = activeSheet.cells[cellKey(r, selected.c)]?.value;
      const val = String(evaluateCellValue(raw ?? '', activeSheet.cells)).trim();
      if (!val) continue;
      filled++;
      const parsed = Number(val.replace(/[,$₹%]/g, ''));
      if (Number.isFinite(parsed) && /^[-+$₹,.%\d\s]+$/.test(val)) {
        numCount++;
        sum += parsed;
      }
    }
    return {
      colLetter: colIndexToLetter(selected.c),
      filled,
      numCount,
      sum: Math.round(sum * 100) / 100,
      avg: numCount > 0 ? Math.round((sum / numCount) * 100) / 100 : 0
    };
  }, [activeSheet, selected.c]);

  const docWordCount = useMemo(() => {
    if (!activeSheet || activeSheet.type !== 'doc') return 0;
    return (activeSheet.docBlocks || [])
      .map((b) => (b.text || '').trim())
      .filter(Boolean)
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;
  }, [activeSheet]);

  if (showHomeHub) {
    return (
      <div className="min-h-screen w-full flex flex-col bg-gradient-to-b from-indigo-50/70 via-slate-50 to-slate-100 text-slate-900 dark:from-indigo-950/30 dark:via-slate-950 dark:to-slate-950 dark:text-slate-100 transition-colors duration-300">
        <div className="h-[3px] w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 shrink-0" />
        <header className="sticky top-0 z-20 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="FlexSheet Docs Logo" className="w-9 h-9 rounded-xl shadow-sm shrink-0" />
            <div>
              <h1 className="font-bold text-base sm:text-lg leading-tight tracking-tight">FlexSheet Docs</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Create Excel, write Docs, or mix & remix both</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/90 hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 shadow-sm transition-colors"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
            <span>{darkMode ? 'Light' : 'Dark'}</span>
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:22px_22px]">
          <div className="w-full max-w-4xl space-y-8">
            <div className="text-center space-y-3 fs-animate-fade-up">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Auto-Saves in Your Browser • Zero Backend Needed</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-slate-900 via-indigo-900 to-violet-900 dark:from-white dark:via-indigo-200 dark:to-violet-200 bg-clip-text text-transparent">
                What would you like to create?
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
                Start fresh with a blank Excel spreadsheet, write a rich Document, or mix both and remix between them in one click.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => {
                  commitWorkbook(createBlankWorkbook());
                  setSelected({ r: 0, c: 0 });
                  setIsEditing(false);
                  setShowHomeHub(false);
                  showToast('Started blank Excel sheet');
                }}
                className="fs-animate-fade-up [animation-delay:60ms] group relative overflow-hidden p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 shadow-sm hover:shadow-xl hover:-translate-y-1 active:scale-[0.99] text-left transition-all duration-200 flex flex-col justify-between gap-4"
              >
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-500 to-blue-500 opacity-80 group-hover:opacity-100 transition-opacity" />
                <div className="space-y-3">
                  <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center group-hover:scale-110 group-hover:-rotate-3 transition-transform duration-200">
                    <Table2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-base">New Blank Excel</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Empty grid with formulas, auto-expanding cells, and + Doc inside any cell.
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center self-start text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 rounded-full">
                  Σ Formulas + Cell Docs
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const now = Date.now();
                  const docId = `doc-${now}`;
                  commitWorkbook({
                    title: 'Untitled Doc',
                    activeSheetId: docId,
                    sheets: [
                      {
                        id: docId,
                        name: 'Doc 1',
                        type: 'doc',
                        docBlocks: [
                          { id: `blk-${now}`, type: 'h1', text: 'Untitled Document' },
                          { id: `blk-${now + 1}`, type: 'p', text: '' }
                        ]
                      }
                    ]
                  });
                  setShowHomeHub(false);
                  showToast('Started blank Doc');
                }}
                className="fs-animate-fade-up [animation-delay:140ms] group relative overflow-hidden p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-violet-400 dark:hover:border-violet-500 shadow-sm hover:shadow-xl hover:-translate-y-1 active:scale-[0.99] text-left transition-all duration-200 flex flex-col justify-between gap-4"
              >
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-violet-500 to-purple-500 opacity-80 group-hover:opacity-100 transition-opacity" />
                <div className="space-y-3">
                  <div className="w-11 h-11 rounded-xl bg-violet-50 dark:bg-violet-950/70 text-violet-600 dark:text-violet-400 flex items-center justify-center group-hover:scale-110 group-hover:-rotate-3 transition-transform duration-200">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-base">New Rich Doc</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Write headings, checklists, and notes — then 1-click Remix → Excel anytime.
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center self-start text-[11px] font-semibold text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/60 px-2.5 py-0.5 rounded-full">
                  Headings + Checklists
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const now = Date.now();
                  commitWorkbook({
                    title: 'Untitled FlexSheet + Docs',
                    activeSheetId: 'sheet-1',
                    sheets: [
                      {
                        id: 'sheet-1',
                        name: 'Sheet 1',
                        type: 'grid',
                        rowCount: 12,
                        colCount: 6,
                        colHeaders: {},
                        colWidths: {},
                        cells: {}
                      },
                      {
                        id: `doc-${now}`,
                        name: 'Doc 1',
                        type: 'doc',
                        docBlocks: [
                          { id: `blk-${now}`, type: 'h1', text: 'Notes & Docs' },
                          { id: `blk-${now + 1}`, type: 'p', text: '' }
                        ]
                      }
                    ]
                  });
                  setSelected({ r: 0, c: 0 });
                  setIsEditing(false);
                  setShowHomeHub(false);
                  showToast('Started Excel + Doc mix');
                }}
                className="fs-animate-fade-up [animation-delay:220ms] group relative overflow-hidden p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 shadow-sm hover:shadow-xl hover:-translate-y-1 active:scale-[0.99] text-left transition-all duration-200 flex flex-col justify-between gap-4"
              >
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500 opacity-80 group-hover:opacity-100 transition-opacity" />
                <div className="space-y-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-110 group-hover:-rotate-3 transition-transform duration-200">
                    <ArrowRightLeft className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-base">Mix Excel + Docs</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Start with both an Excel tab and a Doc tab, and remix between them freely.
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center self-start text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-full">
                  2-Way Sheet ↔ Doc Remix
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowHomeHub(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5" /> Continue Last Workspace ({workbook.title})
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHomeHub(false);
                  setShareTab('import');
                  setShowShareModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" /> Open Shared Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHomeHub(false);
                  setShowExportModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" /> Import CSV / JSON
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  

  return (
    <div className="h-screen w-full flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 overflow-hidden select-none transition-colors duration-300">
      <div className="h-[3px] w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 shrink-0" />
      {/* ====================================================================
          TOP HEADER BAR
      ==================================================================== */}
      <header className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/logo.svg" alt="FlexSheet Docs Logo" className="w-8 h-8 rounded-lg shadow-sm shrink-0" />
          <div className="min-w-0">
            <input
              type="text"
              value={workbook.title}
              onChange={(e) => commitWorkbook((prev) => ({ ...prev, title: e.target.value }))}
              aria-label="Workbook title"
              className="font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-indigo-500 rounded px-1.5 py-0.5 outline-none truncate max-w-[180px] sm:max-w-[280px]"
            />
            <div className="flex items-center gap-2 px-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {saveStatus}
              </span>
              {liveSyncCount > 0 && (
                <span className="hidden sm:inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                  <Radio className="w-3 h-3" /> Synced ({liveSyncCount})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowHomeHub(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 transition-colors"
            title="Back to Start Hub"
          >
            <Home className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
            <span className="hidden lg:inline">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 transition-colors"
            title="Start a new blank workbook or load a template"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span className="hidden sm:inline">New</span>
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 transition-colors"
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
            <span className="hidden md:inline">{darkMode ? 'Light' : 'Dark'}</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoArrange((v) => !v)}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              autoArrange
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-700'
            }`}
            title="Automatically expand columns & rows so long data never squeezes"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto-Arrange {autoArrange ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download / Import</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share & Live Sync</span>
          </button>
        </div>
      </header>

      {/* ====================================================================
          FORMATTING TOOLBAR (Grid Mode)
      ==================================================================== */}
      {activeSheet?.type === 'grid' && (
        <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center gap-1.5 flex-wrap shrink-0">
          {/* Undo / Redo */}
          <div className="flex items-center gap-0.5 bg-slate-100/80 dark:bg-slate-800/70 p-0.5 rounded-xl">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-700 dark:text-slate-300"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-700 dark:text-slate-300"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Bold, Italic, Underline, Strike */}
          <div className="flex items-center gap-0.5 bg-slate-100/80 dark:bg-slate-800/70 p-0.5 rounded-xl">
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { bold: !activeCell?.bold })}
              className={`p-1.5 rounded ${activeCell?.bold ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              title="Bold (Ctrl+B)"
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { italic: !activeCell?.italic })}
              className={`p-1.5 rounded ${activeCell?.italic ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              title="Italic (Ctrl+I)"
            >
              <Italic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { underline: !activeCell?.underline })}
              className={`p-1.5 rounded ${activeCell?.underline ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              title="Underline (Ctrl+U)"
            >
              <Underline className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { strike: !activeCell?.strike })}
              className={`p-1.5 rounded ${activeCell?.strike ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              title="Strikethrough"
            >
              <Strikethrough className="w-4 h-4" />
            </button>
          </div>

          {/* Alignment */}
          <div className="flex items-center gap-0.5 bg-slate-100/80 dark:bg-slate-800/70 p-0.5 rounded-xl">
            {[
              { id: 'left', icon: AlignLeft },
              { id: 'center', icon: AlignCenter },
              { id: 'right', icon: AlignRight }
            ].map(({ id, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => updateCell(selected.r, selected.c, { align: id })}
                className={`p-1.5 rounded ${(activeCell?.align || 'left') === id ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
                title={`Align ${id}`}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>

          {/* Colors */}
          <div className="flex items-center gap-0.5 bg-slate-100/80 dark:bg-slate-800/70 p-0.5 rounded-xl relative">
            <div className="relative">
              <button
                type="button"
                onClick={() => { setShowTextPicker((v) => !v); setShowBgPicker(false); }}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center gap-0.5"
                title="Text Color"
              >
                <Palette className="w-4 h-4" />
                <span className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-600" style={{ backgroundColor: activeCell?.color || (darkMode ? '#F1F5F9' : '#0F172A') }} />
              </button>
              {showTextPicker && (
                <div className="fs-animate-modal absolute left-0 top-9 z-30 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-2 flex items-center gap-1.5">
                  {TEXT_PALETTE.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => { updateCell(selected.r, selected.c, { color: c.value }); setShowTextPicker(false); }}
                      title={c.label}
                      className="w-6 h-6 rounded-full border border-slate-300 dark:border-slate-600 hover:scale-110 transition-transform"
                      style={{ backgroundColor: c.value || (darkMode ? '#F1F5F9' : '#0F172A') }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => { setShowBgPicker((v) => !v); setShowTextPicker(false); }}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center gap-0.5"
                title="Cell Fill Color"
              >
                <PaintBucket className="w-4 h-4" />
                <span className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-600" style={{ backgroundColor: activeCell?.bg || (darkMode ? '#0F172A' : '#FFFFFF') }} />
              </button>
              {showBgPicker && (
                <div className="fs-animate-modal absolute left-0 top-9 z-30 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-2 flex items-center gap-1.5">
                  {BG_PALETTE.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => { updateCell(selected.r, selected.c, { bg: c.value }); setShowBgPicker(false); }}
                      title={c.label}
                      className="w-6 h-6 rounded-full border border-slate-300 dark:border-slate-600 hover:scale-110 transition-transform"
                      style={{ backgroundColor: c.value ? (darkMode ? (DARK_BG_MAP[c.value] || c.value) : c.value) : (darkMode ? '#0F172A' : '#FFFFFF') }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Number Formats & Clear */}
          <div className="flex items-center gap-0.5 bg-slate-100/80 dark:bg-slate-800/70 p-0.5 rounded-xl">
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { numFormat: activeCell?.numFormat === 'currency' ? '' : 'currency', align: 'right' })}
              className={`p-1.5 rounded ${activeCell?.numFormat === 'currency' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              title="Currency Format ($)"
            >
              <DollarSign className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { numFormat: activeCell?.numFormat === 'percent' ? '' : 'percent', align: 'right' })}
              className={`p-1.5 rounded ${activeCell?.numFormat === 'percent' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              title="Percentage Format (%)"
            >
              <Percent className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { numFormat: activeCell?.numFormat === 'number' ? '' : 'number', align: 'right' })}
              className={`p-1.5 rounded ${activeCell?.numFormat === 'number' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              title="Thousands Format (1,000)"
            >
              <Hash className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateCell(selected.r, selected.c, { value: '', bold: false, italic: false, underline: false, strike: false, bg: '', color: '', align: 'left', numFormat: '' })}
              className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
              title="Clear Cell Value & Formatting"
            >
              <Eraser className="w-4 h-4" />
            </button>
          </div>

          {/* Attach Nested Doc inside Cell */}
          <button
            type="button"
            onClick={() => setDocDrawerCell({ r: selected.r, c: selected.c })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/70 dark:text-indigo-300 dark:border-indigo-800 transition-colors"
            title="Open or attach a rich Document inside the selected cell"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{activeCell?.docContent ? 'Edit Cell Doc' : 'Doc in Cell'}</span>
          </button>

          {/* Remix Excel Sheet -> Doc Tab */}
          <button
            type="button"
            onClick={remixSheetToDoc}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-950/60 dark:hover:bg-violet-900/70 dark:text-violet-300 dark:border-violet-800 transition-colors"
            title="Convert & mix this Excel sheet (and its cell docs) into a Rich Doc tab"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Remix → Doc</span>
          </button>

          {/* Density Toggle */}
          <div className="hidden lg:flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 text-[11px] font-medium">
            {['compact', 'comfortable', 'spacious'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDensity(d)}
                className={`px-2 py-0.5 rounded-md capitalize transition-colors ${
                  density === d
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          {/* Unlimited Quick Add */}
          <div className="flex items-center gap-1 ml-auto">
            <div className="relative hidden sm:block">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter rows..."
                className="pl-8 pr-6 py-1 text-xs bg-slate-100 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 border border-transparent focus:border-indigo-300 dark:focus:border-indigo-500 dark:text-slate-100 dark:placeholder-slate-400 rounded-lg outline-none w-36 sm:w-44 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => addRows(5)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
              title="Add 5 more rows"
            >
              <Rows className="w-3.5 h-3.5" />
              <span>+5 Rows</span>
            </button>
            <button
              type="button"
              onClick={() => addColumns(2)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
              title="Add 2 more columns"
            >
              <Columns className="w-3.5 h-3.5" />
              <span>+2 Cols</span>
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          FORMULA & SLASH COMMAND BAR (Grid Mode)
      ==================================================================== */}
      {activeSheet?.type === 'grid' && (
        <div className="bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center gap-2 shrink-0 relative">
          <div className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-indigo-700 dark:text-indigo-300 min-w-[54px] text-center">
            {colIndexToLetter(selected.c)}{selected.r + 1}
          </div>
          <span className="text-xs font-mono text-slate-400 select-none">fx</span>
          <input
            type="text"
            value={activeCell?.value ?? ''}
            onChange={(e) => {
              setIsEditing(true);
              updateCell(selected.r, selected.c, { value: e.target.value });
            }}
            onKeyDown={(e) => handleCellKeyDown(e, selected.r, selected.c)}
            placeholder="Type long text (auto-expands), =SUM(E1:E4), or type / for Slash Commands..."
            className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-indigo-400 dark:focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900/50 dark:text-slate-100 dark:placeholder-slate-400 rounded-lg px-2.5 py-1 text-xs sm:text-sm outline-none select-text"
          />
          <button
            type="button"
            onClick={() => {
              const colL = colIndexToLetter(selected.c);
              const endR = Math.max(1, selected.r);
              const formula = selected.r > 0 ? `=SUM(${colL}1:${colL}${endR})` : '=SUM(A1:A5)';
              updateCell(selected.r, selected.c, { value: formula });
              showToast(`Inserted ${formula}`);
            }}
            className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-mono font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300 text-slate-600 dark:text-slate-300"
            title="Auto-insert =SUM() for the cells above"
          >
            <span>Σ SUM</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const colL = colIndexToLetter(selected.c);
              const endR = Math.max(1, selected.r);
              const formula = selected.r > 0 ? `=AVERAGE(${colL}1:${colL}${endR})` : '=AVERAGE(A1:A5)';
              updateCell(selected.r, selected.c, { value: formula });
              showToast(`Inserted ${formula}`);
            }}
            className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-mono font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-sky-950/60 hover:text-sky-700 dark:hover:text-sky-300 text-slate-600 dark:text-slate-300"
            title="Auto-insert =AVERAGE() for the cells above"
          >
            <span>AVG</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsEditing(true);
              updateCell(selected.r, selected.c, { value: '/' });
              setSlashIndex(0);
            }}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300 text-slate-600 dark:text-slate-300"
            title="Open Slash Command menu"
          >
            <span className="font-mono font-bold">/</span>
            <span>Commands</span>
          </button>

          {/* Floating Slash Command Palette */}
          {filteredSlashCommands.length > 0 && (
            <div className="fs-animate-modal absolute left-20 top-11 z-40 w-80 max-w-[90vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden">
              <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>SLASH COMMANDS</span>
                <span>↑↓ + Enter</span>
              </div>
              <div className="max-h-60 overflow-y-auto py-1">
                {filteredSlashCommands.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      executeSlashCommand(item.id, selected.r, selected.c);
                    }}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                      idx === slashIndex
                        ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-200'
                        : 'hover:bg-slate-50 text-slate-700 dark:hover:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{item.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</div>
                    </div>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {item.cmd}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          MAIN WORKSPACE CANVAS (FlexGrid Sheet OR Rich Doc Sheet)
      ==================================================================== */}
      <main className="flex-1 overflow-auto relative bg-slate-100/60 dark:bg-slate-950">
        {activeSheet?.type === 'grid' ? (
          <div key={activeSheet?.id} className="fs-animate-fade-up p-2 sm:p-3 inline-block min-w-full">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <table className="border-collapse w-full" style={{ tableLayout: 'fixed' }}>
                <thead className="sticky top-0 z-20">
                  <tr className="bg-slate-100/95 dark:bg-slate-800/95 backdrop-blur-sm text-slate-600 dark:text-slate-300">
                    <th className="w-12 border border-slate-200 dark:border-slate-700/80 px-2 py-2 text-[11px] font-semibold text-center text-slate-400 dark:text-slate-500">
                      #
                    </th>
                    {Array.from({ length: activeSheet.colCount }, (_, c) => {
                      const colLetter = colIndexToLetter(c);
                      const customName = activeSheet.colHeaders?.[c];
                      const isColActive = selected.c === c;
                      return (
                        <th
                          key={c}
                          style={{ width: `${computedColWidths[c] || 180}px` }}
                          className={`border border-slate-200 dark:border-slate-700/80 px-2.5 py-2 text-left text-xs font-semibold group relative transition-colors ${
                            isColActive
                              ? 'bg-indigo-50/90 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-200'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {editingColIdx === c ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingColName}
                              onChange={(e) => setEditingColName(e.target.value)}
                              onBlur={() => {
                                updateActiveSheet((s) => ({
                                  ...s,
                                  colHeaders: { ...s.colHeaders, [c]: editingColName.trim() }
                                }));
                                setEditingColIdx(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur();
                                if (e.key === 'Escape') setEditingColIdx(null);
                              }}
                              className="w-full bg-white dark:bg-slate-900 border border-indigo-400 dark:border-indigo-500 rounded px-1.5 py-0.5 text-xs text-slate-900 dark:text-slate-100 outline-none"
                            />
                          ) : (
                            <div className="flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onDoubleClick={() => {
                                  setEditingColIdx(c);
                                  setEditingColName(customName || '');
                                }}
                                onClick={() => {
                                  setEditingColIdx(c);
                                  setEditingColName(customName || '');
                                }}
                                className="truncate text-left hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1.5"
                                title="Click to rename column header"
                              >
                                <span className="font-mono text-[10px] px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                  {colLetter}
                                </span>
                                <span className="truncate">{customName || `Column ${colLetter}`}</span>
                              </button>
                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                <button
                                  type="button"
                                  onClick={() => sortByColumn(c)}
                                  className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400"
                                  title="Sort column A → Z"
                                >
                                  <ArrowUpDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteColumn(c)}
                                  className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                                  title="Delete column"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </th>
                      );
                    })}
                    {/* Quick Add Column Header */}
                    <th className="w-12 border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/60 p-1 text-center">
                      <button
                        type="button"
                        onClick={() => addColumns(1)}
                        className="w-7 h-7 rounded-lg bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center transition-colors"
                        title="Add unlimited column"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRowIndices.map((r) => (
                    <tr key={r} className="group/row">
                      <td className={`border border-slate-200 dark:border-slate-700/80 px-1.5 py-2 text-center align-top transition-colors ${
                        selected.r === r
                          ? 'bg-indigo-50/90 dark:bg-indigo-950/70'
                          : 'bg-slate-50/80 dark:bg-slate-800/60'
                      }`}>
                        <div className="flex flex-col items-center gap-1">
                          <span className={`text-[11px] font-mono font-medium ${
                            selected.r === r
                              ? 'text-indigo-700 dark:text-indigo-300 font-bold'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}>{r + 1}</span>
                          <button
                            type="button"
                            onClick={() => deleteRow(r)}
                            className="opacity-0 group-hover/row:opacity-100 p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity"
                            title="Delete row"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      {Array.from({ length: activeSheet.colCount }, (_, c) => {
                        const cell = activeSheet.cells[cellKey(r, c)];
                        const displayValue = evaluateCellValue(cell?.value ?? '', activeSheet.cells);
                        const isSel = selected.r === r && selected.c === c;
                        

  return (
                          <AutoExpandCell
                            key={c}
                            r={r}
                            c={c}
                            cell={cell}
                            displayValue={displayValue}
                            isSelected={isSel}
                            isEditing={isSel && isEditing}
                            density={density}
                            darkMode={darkMode}
                            onSelect={(rr, cc) => {
                              if (selected.r === rr && selected.c === cc) {
                                setIsEditing(true);
                              } else {
                                setSelected({ r: rr, c: cc });
                                setIsEditing(false);
                              }
                            }}
                            onStartEdit={(rr, cc) => {
                              setSelected({ r: rr, c: cc });
                              setIsEditing(true);
                            }}
                            onChange={(rr, cc, val) => updateCell(rr, cc, { value: val })}
                            onKeyDown={handleCellKeyDown}
                            onOpenDoc={(rr, cc) => setDocDrawerCell({ r: rr, c: cc })}
                          />
                        );
                      })}
                      <td className="border border-slate-200 dark:border-slate-700/80 bg-slate-50/40 dark:bg-slate-800/40" />
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Unlimited Rows Footer Bar */}
              <div className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => addRows(1)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-slate-200 dark:border-slate-700 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Row
                  </button>
                  <button
                    type="button"
                    onClick={() => addRows(10)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                  >
                    +10 Rows
                  </button>
                  <button
                    type="button"
                    onClick={() => addColumns(1)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-slate-200 dark:border-slate-700 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Column
                  </button>
                </div>
                <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 dark:text-slate-400">
                  {activeColStats && activeColStats.filled > 0 && (
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-300 font-mono">
                      <span className="font-semibold">Col {activeColStats.colLetter}:</span>
                      <span>{activeColStats.filled} filled</span>
                      {activeColStats.numCount > 0 && (
                        <>
                          <span>• Sum {activeColStats.sum}</span>
                          <span>• Avg {activeColStats.avg}</span>
                        </>
                      )}
                    </div>
                  )}
                  <span>{activeSheet.rowCount} rows × {activeSheet.colCount} cols</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ==================================================================
             RICH DOC SHEET VIEW (Docs inside the Excel Workbook!)
          ================================================================== */
          <div key={activeSheet?.id} className="fs-animate-fade-up max-w-3xl mx-auto my-6 px-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-10 select-text">
              <div className="flex items-center justify-between gap-2 pb-4 mb-6 border-b border-slate-100 dark:border-slate-800 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/70 px-2.5 py-1 rounded-full">
                    <FileText className="w-3.5 h-3.5" /> Embedded Doc Sheet
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium px-1.5">
                    {(activeSheet.docBlocks || []).length} blocks • {docWordCount} words
                  </span>
                  <button
                    type="button"
                    onClick={remixDocToSheet}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-950/60 dark:hover:bg-violet-900/70 dark:text-violet-300 dark:border-violet-800 transition-colors"
                    title="Convert & remix this Document into an Excel Grid sheet"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Remix → Excel</span>
                  </button>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {[
                    { type: 'h1', label: 'H1', icon: Heading1 },
                    { type: 'h2', label: 'H2', icon: Heading2 },
                    { type: 'p', label: 'Text', icon: Type },
                    { type: 'bullet', label: 'Bullet', icon: List },
                    { type: 'todo', label: 'Checklist', icon: CheckSquare },
                    { type: 'quote', label: 'Quote', icon: Quote },
                    { type: 'callout', label: 'Callout', icon: Sparkles },
                    { type: 'code', label: 'Code', icon: Code2 },
                    { type: 'divider', label: 'Divider', icon: Minus }
                  ].map(({ type, label, icon: Icon }) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => addDocBlock(type)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300 text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {(activeSheet.docBlocks || []).map((block, bIdx, allBlocks) => (
                  <div key={block.id} className="group flex items-start gap-2">
                    {block.type === 'todo' && (
                      <button
                        type="button"
                        onClick={() => updateDocBlock(block.id, { checked: !block.checked })}
                        className="mt-1.5 text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 shrink-0"
                      >
                        {block.checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400 dark:text-slate-500" />}
                      </button>
                    )}
                    {block.type === 'bullet' && (
                      <span className="mt-1.5 text-indigo-500 dark:text-indigo-400 font-bold select-none shrink-0 px-1">•</span>
                    )}
                    {block.type === 'callout' && (
                      <Sparkles className="w-4 h-4 mt-2.5 text-amber-500 shrink-0" />
                    )}
                    {block.type === 'divider' ? (
                      <div className="flex-1 py-3">
                        <hr className="border-slate-200 dark:border-slate-700" />
                      </div>
                    ) : (
                      <textarea
                        ref={(el) => {
                          if (el) {
                            el.style.height = 'auto';
                            el.style.height = `${el.scrollHeight}px`;
                          }
                        }}
                        rows={1}
                        value={block.text}
                        onChange={(e) => {
                          e.target.style.height = 'auto';
                          e.target.style.height = `${e.target.scrollHeight}px`;
                          updateDocBlock(block.id, { text: e.target.value });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && (block.type === 'todo' || block.type === 'bullet')) {
                            e.preventDefault();
                            insertDocBlockAfter(block.id, block.type);
                          }
                        }}
                        placeholder={`Write ${block.type}...`}
                        className={`w-full bg-transparent outline-none resize-none overflow-hidden rounded-lg px-2.5 py-1.5 focus:bg-slate-50 dark:focus:bg-slate-800/60 transition-colors ${
                          block.type === 'h1'
                            ? 'text-2xl font-bold text-slate-900 dark:text-slate-100'
                            : block.type === 'h2'
                            ? 'text-lg font-semibold text-slate-800 dark:text-slate-200 mt-2'
                            : block.type === 'quote'
                            ? 'border-l-4 border-indigo-400 dark:border-indigo-500 pl-4 py-2 bg-indigo-50/40 dark:bg-indigo-950/40 italic text-slate-700 dark:text-slate-300 text-sm'
                            : block.type === 'callout'
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 rounded-xl px-3 py-2 text-sm text-slate-800 dark:text-amber-100'
                            : block.type === 'code'
                            ? 'font-mono text-xs bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-800 dark:text-emerald-300'
                            : block.type === 'todo' && block.checked
                            ? 'text-sm text-slate-400 dark:text-slate-500 line-through'
                            : 'text-sm text-slate-700 dark:text-slate-300 leading-relaxed'
                        }`}
                        style={{ minHeight: block.type === 'h1' ? '44px' : '34px' }}
                      />
                    )}
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        disabled={bIdx === 0}
                        onClick={() => moveDocBlock(block.id, -1)}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Move block up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={bIdx === allBlocks.length - 1}
                        onClick={() => moveDocBlock(block.id, 1)}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Move block down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDocBlock(block.id)}
                        className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        title="Delete block"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ====================================================================
          BOTTOM SHEET TABS BAR (FlexGrid Sheets + Doc Sheets)
      ==================================================================== */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {workbook.sheets.map((sheet) => {
            const isActive = sheet.id === activeSheet?.id;
            

  return (
              <div
                key={sheet.id}
                className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all duration-150 cursor-pointer hover:-translate-y-0.5 ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800 shadow-sm'
                    : 'bg-slate-50 text-slate-600 border-transparent hover:bg-slate-100 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
                onClick={() => {
                  commitWorkbook((prev) => ({ ...prev, activeSheetId: sheet.id }));
                  setSelected({ r: 0, c: 0 });
                  setIsEditing(false);
                }}
              >
                {sheet.type === 'doc' ? (
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Table2 className="w-3.5 h-3.5 shrink-0" />
                )}

                {editingSheetId === sheet.id ? (
                  <input
                    type="text"
                    autoFocus
                    value={editingSheetName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setEditingSheetName(e.target.value)}
                    onBlur={() => {
                      const trimmed = editingSheetName.trim();
                      if (trimmed) {
                        commitWorkbook((prev) => ({
                          ...prev,
                          sheets: prev.sheets.map((s) => (s.id === sheet.id ? { ...s, name: trimmed } : s))
                        }));
                      }
                      setEditingSheetId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') setEditingSheetId(null);
                    }}
                    className="w-24 bg-white dark:bg-slate-900 border border-indigo-400 dark:border-indigo-500 rounded px-1 py-0.5 text-xs text-slate-900 dark:text-slate-100 outline-none"
                  />
                ) : (
                  <span
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingSheetId(sheet.id);
                      setEditingSheetName(sheet.name);
                    }}
                    title="Double-click to rename tab"
                    className="whitespace-nowrap"
                  >
                    {sheet.name}
                  </span>
                )}

                {workbook.sheets.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSheet(sheet.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity"
                    title="Delete tab"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <div className="flex items-center gap-1 pl-1 border-l border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => addNewSheet('grid')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Sheet
            </button>
            <button
              type="button"
              onClick={() => addNewSheet('doc')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Doc Tab
            </button>
            <button
              type="button"
              onClick={duplicateActiveSheet}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950/60 hover:text-violet-700 dark:hover:text-violet-300 whitespace-nowrap"
              title="Duplicate current tab to remix it"
            >
              <Copy className="w-3.5 h-3.5" /> Remix Tab
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setConfirmResetOpen(true)}
          className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 px-2 py-1 rounded whitespace-nowrap"
          title="Start a blank workspace or load demo template"
        >
          <FilePlus2 className="w-3.5 h-3.5" /> New / Reset
        </button>
      </footer>

      {/* ====================================================================
          NESTED DOC INSIDE CELL DRAWER
      ==================================================================== */}
      {docDrawerCell && drawerCellData && (
        <div className="fs-animate-backdrop fixed inset-0 z-50 bg-slate-900/30 dark:bg-slate-950/60 backdrop-blur-[2px] flex justify-end">
          <div className="fs-animate-drawer w-full max-w-lg bg-white dark:bg-slate-900 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col select-text">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 font-mono text-xs font-bold">
                  {colIndexToLetter(docDrawerCell.c)}{docDrawerCell.r + 1}
                </span>
                <h2 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">Document Inside Cell</h2>
              </div>
              <button
                type="button"
                onClick={() => setDocDrawerCell(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  value={drawerCellData.docTitle || ''}
                  onChange={(e) => updateCell(docDrawerCell.r, docDrawerCell.c, { docTitle: e.target.value })}
                  placeholder="e.g. Meeting Notes, Project Spec, Research Brief..."
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-indigo-400 dark:focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900/50 text-slate-900 dark:text-slate-100 dark:placeholder-slate-400 text-sm font-semibold outline-none"
                />
              </div>

              <div className="flex-1 flex flex-col">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
                  Full Document Content
                </label>
                <textarea
                  rows={14}
                  value={drawerCellData.docContent || ''}
                  onChange={(e) => updateCell(docDrawerCell.r, docDrawerCell.c, { docContent: e.target.value })}
                  placeholder="Write detailed notes, checklists, requirements, or paragraphs inside this cell. Saved automatically to your browser..."
                  className="w-full px-3.5 py-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-indigo-400 dark:focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900/50 text-slate-900 dark:text-slate-100 dark:placeholder-slate-400 text-sm leading-relaxed outline-none resize-y"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  updateCell(docDrawerCell.r, docDrawerCell.c, { docTitle: '', docContent: '' });
                  setDocDrawerCell(null);
                  showToast('Removed nested doc from cell');
                }}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300"
              >
                Remove Doc
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const md = `# ${drawerCellData.docTitle || 'Cell Document'}\n\n${drawerCellData.docContent || ''}`;
                    safeCopyToClipboard(md);
                    showToast('Copied cell doc as Markdown!');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  <Copy className="w-3 h-3" /> Copy MD
                </button>
                <button
                  type="button"
                  onClick={promoteCellDocToTab}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-50 dark:bg-violet-950/60 hover:bg-violet-100 dark:hover:bg-violet-900/70 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 text-xs font-semibold"
                >
                  <ArrowRightLeft className="w-3 h-3" /> Promote → Doc Tab
                </button>
                <button
                  type="button"
                  onClick={() => setDocDrawerCell(null)}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          EXPORT & IMPORT MODAL (PDF, Excel, CSV, TSV, MD, HTML, JSON)
      ==================================================================== */}
      {showExportModal && (
        <div className="fs-animate-backdrop fixed inset-0 z-50 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="fs-animate-modal bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-xl overflow-hidden select-text">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-slate-900 dark:text-slate-100 text-base">Download & Import</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">100% browser-powered — instant exports with zero backend</p>
              </div>
              <button type="button" onClick={() => setShowExportModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'excel', title: 'Excel (.xls)', desc: 'All tabs + styles', icon: FileSpreadsheet, color: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-800' },
                  { id: 'pdf', title: 'PDF (.pdf)', desc: 'Direct PDF download', icon: FileText, color: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/50 dark:border-rose-800' },
                  { id: 'csv', title: 'CSV (.csv)', desc: 'Active sheet data', icon: Table2, color: 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-950/50 dark:border-indigo-800' },
                  { id: 'tsv', title: 'TSV (.tsv)', desc: 'Tab-separated', icon: Table2, color: 'text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-950/50 dark:border-sky-800' },
                  { id: 'md', title: 'Markdown (.md)', desc: 'Tables + Cell Docs', icon: FileCode, color: 'text-slate-700 bg-slate-100 border-slate-200 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700' },
                  { id: 'html', title: 'HTML (.html)', desc: 'Styled webpage', icon: ExternalLink, color: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800' },
                  { id: 'json', title: 'JSON Backup', desc: 'Full restore file', icon: FileJson, color: 'text-violet-700 bg-violet-50 border-violet-200 dark:text-violet-300 dark:bg-violet-950/50 dark:border-violet-800' },
                  { id: 'print', title: 'Print / PDF', desc: 'Browser print view', icon: Printer, color: 'text-slate-700 bg-white border-slate-200 dark:text-slate-200 dark:bg-slate-800/70 dark:border-slate-700' }
                ].map(({ id, title, desc, icon: Icon, color }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleExport(id)}
                    className={`p-3 rounded-xl border text-left hover:shadow-md transition-all flex flex-col gap-1 ${color}`}
                  >
                    <Icon className="w-4 h-4" />
                    <div className="font-semibold text-xs">{title}</div>
                    <div className="text-[11px] opacity-80">{desc}</div>
                  </button>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 cursor-pointer transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Import JSON Backup or CSV / TSV File</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Restore a full workbook or add a CSV as a new sheet</div>
                    </div>
                  </div>
                  <input type="file" accept=".json,.csv,.tsv,.txt" onChange={handleFileImport} className="hidden" />
                  <span className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-medium shrink-0">Browse</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          SHARE & LIVE SYNC MODAL (100% Frontend)
      ==================================================================== */}
      {showShareModal && (
        <div className="fs-animate-backdrop fixed inset-0 z-50 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="fs-animate-modal bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg overflow-hidden select-text">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-semibold text-slate-900 dark:text-slate-100 text-base">Share & Live Sync</h2>
              </div>
              <button type="button" onClick={() => setShowShareModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-3 flex gap-2 border-b border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShareTab('share')}
                className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  shareTab === 'share' ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300' : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                Share Link & Code
              </button>
              <button
                type="button"
                onClick={() => setShareTab('import')}
                className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  shareTab === 'import' ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300' : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                Open Shared Link / Code
              </button>
            </div>

            <div className="p-5 space-y-4">
              {shareTab === 'share' ? (
                <>
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5">
                    <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                    <div className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                      {shareApiAvailable && activeShareId ? (
                        <>
                          <strong>Short Live Link Active ({activeShareId}):</strong> Anyone with this short link can open and sync edits live across tabs or devices on your network!
                        </>
                      ) : (
                        <>
                          <strong>Live Multi-Tab Sync is Active:</strong> Open this app in multiple tabs on your browser and every edit updates live in real time via <code className="font-mono">BroadcastChannel</code>.
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Universal Share Link <span className="font-normal text-slate-500 dark:text-slate-400">(Works anywhere in the world — no backend needed)</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={isGeneratingShare && !universalShareUrl ? 'Compressing link...' : universalShareUrl}
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-600 dark:text-slate-300 outline-none"
                      />
                      <button
                        type="button"
                        disabled={!universalShareUrl}
                        onClick={() => {
                          safeCopyToClipboard(universalShareUrl);
                          showToast('Copied Universal Share Link!');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy Link
                      </button>
                    </div>
                  </div>

                  {liveRoomUrl && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Short Live Room Link <span className="font-normal text-slate-500 dark:text-slate-400">(Code: {activeShareId} — live sync on this server)</span>
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          readOnly
                          value={liveRoomUrl}
                          className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-600 dark:text-slate-300 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            safeCopyToClipboard(liveRoomUrl);
                            showToast('Copied Short Live Room Link!');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" /> Copy Short
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Compressed Share Code <span className="font-normal text-slate-500 dark:text-slate-400">(Paste on any PC / Phone)</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={isGeneratingShare && !compressedShareCode ? 'Compressing...' : compressedShareCode}
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-600 dark:text-slate-300 outline-none"
                      />
                      <button
                        type="button"
                        disabled={!compressedShareCode}
                        onClick={() => {
                          safeCopyToClipboard(compressedShareCode);
                          showToast('Copied Compressed Share Code!');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-40 text-white text-xs font-semibold shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy Code
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Paste any Share Link (#f=..., #s=..., #flexsheet=...) or Share Code
                  </label>
                  <textarea
                    rows={4}
                    value={importCodeInput}
                    onChange={(e) => setImportCodeInput(e.target.value)}
                    placeholder="Paste #f=..., #s=..., or share code here..."
                    className="w-full p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-indigo-400 dark:focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900/50 text-slate-900 dark:text-slate-100 dark:placeholder-slate-400 text-xs font-mono outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleImportShareCode}
                    disabled={!importCodeInput.trim()}
                    className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <FolderOpen className="w-4 h-4" /> Load Shared Workbook
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          RESET CONFIRMATION MODAL (No window.confirm!)
      ==================================================================== */}
      {confirmResetOpen && (
        <div className="fs-animate-backdrop fixed inset-0 z-50 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="fs-animate-modal bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-indigo-600 dark:text-indigo-400">
              <FilePlus2 className="w-5 h-5" />
              <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">New Blank Workspace or Demo?</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Start with a clean blank Excel sheet (you can mix Docs & remix tabs anytime), or load the sample demo template.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  commitWorkbook(createBlankWorkbook());
                  setSelected({ r: 0, c: 0 });
                  setIsEditing(false);
                  setConfirmResetOpen(false);
                  showToast('Started blank Excel workspace');
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center gap-1.5"
              >
                <Table2 className="w-3.5 h-3.5" /> Blank Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  const docId = `doc-${Date.now()}`;
                  commitWorkbook({
                    title: 'Untitled Doc',
                    activeSheetId: docId,
                    sheets: [
                      {
                        id: docId,
                        name: 'Doc 1',
                        type: 'doc',
                        docBlocks: [
                          { id: `blk-${Date.now()}`, type: 'h1', text: 'Untitled Document' },
                          { id: `blk-${Date.now() + 1}`, type: 'p', text: '' }
                        ]
                      }
                    ]
                  });
                  setConfirmResetOpen(false);
                  showToast('Started blank Doc workspace');
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" /> Blank Doc
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = Date.now();
                  commitWorkbook({
                    title: 'Untitled FlexSheet + Docs',
                    activeSheetId: 'sheet-1',
                    sheets: [
                      {
                        id: 'sheet-1',
                        name: 'Sheet 1',
                        type: 'grid',
                        rowCount: 12,
                        colCount: 6,
                        colHeaders: {},
                        colWidths: {},
                        cells: {}
                      },
                      {
                        id: `doc-${now}`,
                        name: 'Doc 1',
                        type: 'doc',
                        docBlocks: [
                          { id: `blk-${now}`, type: 'h1', text: 'Notes & Docs' },
                          { id: `blk-${now + 1}`, type: 'p', text: '' }
                        ]
                      }
                    ]
                  });
                  setSelected({ r: 0, c: 0 });
                  setIsEditing(false);
                  setConfirmResetOpen(false);
                  showToast('Started Excel + Doc mix workspace');
                }}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" /> Excel + Doc Mix
              </button>
              <button
                type="button"
                onClick={() => {
                  commitWorkbook(createInitialWorkbook());
                  setConfirmResetOpen(false);
                  showToast('Loaded sample demo template');
                }}
                className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" /> Load Demo
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TOAST NOTIFICATION
      ==================================================================== */}
      {toast && (
        <div className="fs-animate-toast fixed bottom-14 right-4 z-50 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-white text-xs font-medium shadow-lg flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
