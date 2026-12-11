import React, { useEffect, useRef, useState } from 'react';
import { Copy, Trash2, ArrowUpToLine, ArrowDownToLine, GripHorizontal } from 'lucide-react';
import { NOTE_THEMES } from '../constants/themes';
import type { NoteCard, NoteThemeId, ToolId } from '../types/board';

interface NoteCardViewProps {
  note: NoteCard;
  zoom: number;
  isLightBoard: boolean;
  isSelected: boolean;
  isEditing: boolean;
  activeTool: ToolId;
  onSelect: (id: string, additive: boolean) => void;
  onStartEdit: (id: string) => void;
  onEndEdit: () => void;
  onChange: (id: string, patch: Partial<NoteCard>, pushHistory?: boolean) => void;
  onDragMove: (id: string, dx: number, dy: number) => void;
  onDragEnd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
}

export const NoteCardView: React.FC<NoteCardViewProps> = ({
  note,
  zoom,
  isLightBoard,
  isSelected,
  isEditing,
  activeTool,
  onSelect,
  onStartEdit,
  onEndEdit,
  onChange,
  onDragMove,
  onDragEnd,
  onDuplicate,
  onDelete,
  onBringToFront,
  onSendToBack,
}) => {
  const theme = NOTE_THEMES[note.theme];
  const editorRef = useRef<HTMLDivElement>(null);
  const [showColors, setShowColors] = useState(false);

  // Sync external HTML changes (e.g. Undo/Redo) when not actively typing
  useEffect(() => {
    if (editorRef.current && document.activeElement !== editorRef.current) {
      if (editorRef.current.innerHTML !== note.contentHtml) {
        editorRef.current.innerHTML = note.contentHtml;
      }
    }
  }, [note.contentHtml]);

  const isDrawingTool =
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'shape' ||
    activeTool === 'eraser' ||
    activeTool === 'laser' ||
    activeTool === 'hand';

  const handleHeaderPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input')) return;
    e.stopPropagation();

    onSelect(note.id, e.shiftKey);

    let lastX = e.clientX;
    let lastY = e.clientY;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - lastX) / zoom;
      const dy = (ev.clientY - lastY) / zoom;
      lastX = ev.clientX;
      lastY = ev.clientY;
      onDragMove(note.id, dx, dy);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onDragEnd();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = note.width;
    const startH = note.height;

    const onMove = (ev: PointerEvent) => {
      const dw = (ev.clientX - startX) / zoom;
      const dh = (ev.clientY - startY) / zoom;
      onChange(
        note.id,
        {
          width: Math.max(220, Math.round(startW + dw)),
          height: Math.max(140, Math.round(startH + dh)),
        },
        false
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onDragEnd();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleBodyClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
      const cb = target as HTMLInputElement;
      if (cb.checked) cb.setAttribute('checked', 'checked');
      else cb.removeAttribute('checked');
      if (editorRef.current) {
        onChange(note.id, { contentHtml: editorRef.current.innerHTML, updatedAt: Date.now() }, true);
      }
      return;
    }
    if (!isEditing) {
      onSelect(note.id, e.shiftKey);
      onStartEdit(note.id);
    }
  };

  const syncHtml = () => {
    if (!editorRef.current) return;
    onChange(note.id, { contentHtml: editorRef.current.innerHTML, updatedAt: Date.now() }, false);
  };

  return (
    <div
      data-note-id={note.id}
      onPointerDown={(e) => {
        if (!isDrawingTool) e.stopPropagation();
      }}
      style={{
        position: 'absolute',
        left: note.x,
        top: note.y,
        width: note.width,
        height: note.height,
        zIndex: note.zIndex,
        backgroundColor: isLightBoard ? theme.lightBg : theme.darkBg,
        borderColor: isSelected ? theme.accent : `${theme.accent}66`,
        boxShadow: isSelected
          ? `0 0 0 2px ${theme.accent}, 0 12px 36px -6px ${theme.glow}`
          : `0 0 24px -8px ${theme.glow}, 0 10px 30px rgba(0,0,0,0.45)`,
        pointerEvents: isDrawingTool ? 'none' : 'auto',
      }}
      className={`rounded-2xl border backdrop-blur-md flex flex-col transition-shadow duration-150 ${
        isLightBoard ? 'text-zinc-900' : 'text-zinc-100'
      }`}
    >
      {/* Header Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        style={{
          backgroundColor: isLightBoard ? theme.headerBgLight : theme.headerBgDark,
          borderBottom: `1px solid ${theme.accent}33`,
          touchAction: 'none',
        }}
        className="px-3 py-2 rounded-t-2xl flex items-center gap-2 cursor-grab active:cursor-grabbing shrink-0"
      >
        <GripHorizontal className="w-3.5 h-3.5 shrink-0 opacity-60" style={{ color: theme.accent }} />
        <input
          type="text"
          value={note.title}
          placeholder="Note Title..."
          onChange={(e) => onChange(note.id, { title: e.target.value, updatedAt: Date.now() }, false)}
          onFocus={() => onStartEdit(note.id)}
          onBlur={() => onEndEdit()}
          className={`flex-1 min-w-0 bg-transparent text-xs font-semibold tracking-wide outline-none truncate ${
            isLightBoard ? 'text-zinc-900 placeholder:text-zinc-500' : 'text-white placeholder:text-zinc-400'
          }`}
          style={{ fontFamily: "'Plus Jakarta Sans', Inter, sans-serif" }}
        />

        {/* Semantic Color Picker Dot */}
        <div className="relative flex items-center">
          <button
            title={`Theme: ${theme.label} (${theme.role})`}
            onClick={(e) => {
              e.stopPropagation();
              setShowColors((v) => !v);
            }}
            className="w-3.5 h-3.5 rounded-full border border-white/40 hover:scale-110 transition-transform"
            style={{ backgroundColor: theme.accent }}
          />
          {showColors && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className={`absolute right-0 top-6 z-50 p-1.5 rounded-xl border flex gap-1.5 shadow-xl backdrop-blur-xl ${
                isLightBoard ? 'bg-white border-zinc-200' : 'bg-zinc-900/95 border-white/15'
              }`}
            >
              {(Object.keys(NOTE_THEMES) as NoteThemeId[]).map((tid) => (
                <button
                  key={tid}
                  title={`${NOTE_THEMES[tid].label} — ${NOTE_THEMES[tid].role}`}
                  onClick={() => {
                    onChange(note.id, { theme: tid, updatedAt: Date.now() }, true);
                    setShowColors(false);
                  }}
                  className={`w-4 h-4 rounded-full border transition-transform hover:scale-115 ${
                    note.theme === tid ? 'ring-2 ring-white scale-110' : 'border-white/30'
                  }`}
                  style={{ backgroundColor: NOTE_THEMES[tid].accent }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-0.5 opacity-70 hover:opacity-100 transition-opacity">
          <button
            title="Bring to Front"
            onClick={(e) => {
              e.stopPropagation();
              onBringToFront(note.id);
            }}
            className="p-1 rounded hover:bg-white/10"
          >
            <ArrowUpToLine className="w-3 h-3" />
          </button>
          <button
            title="Send to Back"
            onClick={(e) => {
              e.stopPropagation();
              onSendToBack(note.id);
            }}
            className="p-1 rounded hover:bg-white/10"
          >
            <ArrowDownToLine className="w-3 h-3" />
          </button>
          <button
            title="Duplicate Note"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(note.id);
            }}
            className="p-1 rounded hover:bg-white/10"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            title="Delete Note"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(note.id);
            }}
            className="p-1 rounded hover:bg-rose-500/20 hover:text-rose-400"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Rich Text Editable Body */}
      <div
        ref={editorRef}
        contentEditable={!isDrawingTool}
        suppressContentEditableWarning
        onClick={handleBodyClick}
        onFocus={() => onStartEdit(note.id)}
        onInput={syncHtml}
        onBlur={() => {
          syncHtml();
          onEndEdit();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
        }}
        className={`note-editor flex-1 p-3.5 text-[13.5px] leading-relaxed overflow-y-auto outline-none select-text cursor-text ${
          isLightBoard ? 'note-editor-light' : 'note-editor-dark'
        }`}
      />

      {/* Resize Handle */}
      {!isDrawingTool && (
        <div
          onPointerDown={handleResizePointerDown}
          title="Drag to resize"
          style={{ touchAction: 'none' }}
          className="absolute right-0 bottom-0 w-6 h-6 sm:w-4 sm:h-4 cursor-nwse-resize flex items-end justify-end p-1 opacity-50 hover:opacity-100"
        >
          <div
            className="w-2 h-2 border-r-2 border-b-2 rounded-br-sm"
            style={{ borderColor: theme.accent }}
          />
        </div>
      )}
    </div>
  );
};
