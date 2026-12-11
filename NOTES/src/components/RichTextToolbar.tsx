import React from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  CheckSquare,
  Code,
  MessageSquareQuote,
  Highlighter,
  Heading1,
  Heading2,
  Heading3,
  Eraser,
} from 'lucide-react';
import { TEXT_HIGHLIGHT_COLORS } from '../constants/themes';

interface RichTextToolbarProps {
  isLight: boolean;
  onSyncNote: () => void;
}

export const RichTextToolbar: React.FC<RichTextToolbarProps> = ({ isLight, onSyncNote }) => {
  const exec = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    onSyncNote();
  };

  const insertHtml = (html: string) => {
    document.execCommand('insertHTML', false, html);
    onSyncNote();
  };

  const insertChecklist = () => {
    insertHtml(
      `<div class="checklist-item"><input type="checkbox" /> <span>To-do item</span></div><p><br></p>`
    );
  };

  const insertCallout = () => {
    insertHtml(`<div class="callout-box"><strong>Note:</strong> Key takeaway here...</div><p><br></p>`);
  };

  const insertCodeSnippet = () => {
    const sel = window.getSelection()?.toString();
    if (sel && sel.trim().length > 0) {
      insertHtml(`<span class="code-inline">${sel}</span>&nbsp;`);
    } else {
      insertHtml(`<span class="code-inline">code()</span>&nbsp;`);
    }
  };

  const applyHighlight = (bgColor: string) => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    document.execCommand('hiliteColor', false, bgColor);
    onSyncNote();
  };

  const btnCls = `p-1.5 rounded-md transition-colors flex items-center justify-center ${
    isLight
      ? 'text-zinc-700 hover:bg-zinc-200/80 hover:text-zinc-950'
      : 'text-zinc-300 hover:bg-white/10 hover:text-white'
  }`;

  const divCls = `w-px h-4 mx-0.5 ${isLight ? 'bg-zinc-300' : 'bg-white/15'}`;

  return (
    <div
      onMouseDown={(e) => e.preventDefault()}
      className={`fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-16px)] overflow-x-auto flex items-center gap-0.5 px-2 sm:px-2.5 py-1.5 rounded-xl border backdrop-blur-xl shadow-2xl transition-all ${
        isLight
          ? 'bg-white/90 border-zinc-200/90 shadow-zinc-900/10'
          : 'bg-zinc-950/85 border-white/15 shadow-black/70'
      }`}
    >
      <button title="Heading 1" className={btnCls} onClick={() => exec('formatBlock', 'H1')}>
        <Heading1 className="w-3.5 h-3.5" />
      </button>
      <button title="Heading 2" className={btnCls} onClick={() => exec('formatBlock', 'H2')}>
        <Heading2 className="w-3.5 h-3.5" />
      </button>
      <button title="Heading 3" className={btnCls} onClick={() => exec('formatBlock', 'H3')}>
        <Heading3 className="w-3.5 h-3.5" />
      </button>

      <div className={divCls} />

      <button title="Bold (Ctrl+B)" className={btnCls} onClick={() => exec('bold')}>
        <Bold className="w-3.5 h-3.5" />
      </button>
      <button title="Italic (Ctrl+I)" className={btnCls} onClick={() => exec('italic')}>
        <Italic className="w-3.5 h-3.5" />
      </button>
      <button title="Underline (Ctrl+U)" className={btnCls} onClick={() => exec('underline')}>
        <Underline className="w-3.5 h-3.5" />
      </button>
      <button title="Strikethrough" className={btnCls} onClick={() => exec('strikeThrough')}>
        <Strikethrough className="w-3.5 h-3.5" />
      </button>

      <div className={divCls} />

      <button title="Bullet List" className={btnCls} onClick={() => exec('insertUnorderedList')}>
        <List className="w-3.5 h-3.5" />
      </button>
      <button title="Numbered List" className={btnCls} onClick={() => exec('insertOrderedList')}>
        <ListOrdered className="w-3.5 h-3.5" />
      </button>
      <button title="Interactive Checklist" className={btnCls} onClick={insertChecklist}>
        <CheckSquare className="w-3.5 h-3.5" />
      </button>

      <div className={divCls} />

      <button title="Callout Box" className={btnCls} onClick={insertCallout}>
        <MessageSquareQuote className="w-3.5 h-3.5" />
      </button>
      <button title="Code Snippet" className={btnCls} onClick={insertCodeSnippet}>
        <Code className="w-3.5 h-3.5" />
      </button>

      <div className={divCls} />

      <div className="flex items-center gap-1 px-1" title="Highlight Selected Text">
        <Highlighter className={`w-3.5 h-3.5 mr-0.5 ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`} />
        {TEXT_HIGHLIGHT_COLORS.map((hl) => (
          <button
            key={hl.name}
            title={`Highlight: ${hl.name}`}
            onClick={() => applyHighlight(hl.color)}
            className="w-4 h-4 rounded-full border border-white/25 hover:scale-110 transition-transform"
            style={{ backgroundColor: hl.text }}
          />
        ))}
        <button
          title="Remove Highlight"
          onClick={() => applyHighlight('transparent')}
          className={btnCls}
        >
          <Eraser className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
