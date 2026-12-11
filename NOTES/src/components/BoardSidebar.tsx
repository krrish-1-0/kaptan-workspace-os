import React, { useRef, useState } from 'react';
import {
  Plus,
  Search,
  Copy,
  Trash2,
  Download,
  Upload,
  X,
  Edit3,
  Check,
  Layers,
} from 'lucide-react';
import { BOARD_TAG_COLORS } from '../constants/themes';
import type { Board } from '../types/board';

interface BoardSidebarProps {
  open: boolean;
  isLight: boolean;
  boards: Board[];
  activeBoardId: string;
  onClose: () => void;
  onSelectBoard: (id: string) => void;
  onCreateBoard: () => void;
  onRenameBoard: (id: string, name: string) => void;
  onTagBoard: (id: string, color: string) => void;
  onDuplicateBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
  onExportJSON: () => void;
  onImportJSON: (file: File) => void;
}

export const BoardSidebar: React.FC<BoardSidebarProps> = ({
  open,
  isLight,
  boards,
  activeBoardId,
  onClose,
  onSelectBoard,
  onCreateBoard,
  onRenameBoard,
  onTagBoard,
  onDuplicateBoard,
  onDeleteBoard,
  onExportJSON,
  onImportJSON,
}) => {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? boards.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          b.notes.some(
            (n) =>
              n.title.toLowerCase().includes(q) ||
              n.contentHtml.toLowerCase().includes(q)
          )
      )
    : boards;

  const startRename = (b: Board) => {
    setEditingId(b.id);
    setDraftName(b.name);
  };

  const commitRename = (id: string) => {
    if (draftName.trim()) {
      onRenameBoard(id, draftName.trim());
    }
    setEditingId(null);
  };

  return (
    <aside
      className={`fixed left-2 sm:left-3 top-14 sm:top-16 bottom-3 w-[calc(100vw-16px)] sm:w-72 z-50 rounded-2xl border backdrop-blur-2xl shadow-2xl flex flex-col overflow-hidden transition-all ${
        isLight
          ? 'bg-white/90 border-zinc-200 text-zinc-900 shadow-zinc-900/10'
          : 'bg-zinc-950/88 border-white/12 text-zinc-100 shadow-black/80'
      }`}
    >
      {/* Header */}
      <div
        className={`px-4 py-3 border-b flex items-center justify-between ${
          isLight ? 'border-zinc-200' : 'border-white/10'
        }`}
      >
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-bold uppercase tracking-wider opacity-80">
            Notebooks ({boards.length})
          </span>
        </div>
        <button
          onClick={onClose}
          className={`p-1 rounded-lg ${isLight ? 'hover:bg-zinc-200' : 'hover:bg-white/10'}`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search + New Board */}
      <div className="p-3 space-y-2">
        <div
          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs ${
            isLight
              ? 'bg-zinc-100 border-zinc-200 text-zinc-800'
              : 'bg-white/5 border-white/10 text-zinc-200'
          }`}
        >
          <Search className="w-3.5 h-3.5 opacity-50 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search boards & notes..."
            className="bg-transparent outline-none flex-1 min-w-0"
          />
        </div>

        <button
          onClick={onCreateBoard}
          className="w-full py-2 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> New Board
        </button>
      </div>

      {/* Board List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-2 space-y-1">
        {filtered.map((b) => {
          const isActive = b.id === activeBoardId;
          return (
            <div
              key={b.id}
              onClick={() => onSelectBoard(b.id)}
              className={`group p-2.5 rounded-xl border cursor-pointer transition-all ${
                isActive
                  ? isLight
                    ? 'bg-cyan-50 border-cyan-400/60'
                    : 'bg-white/10 border-cyan-400/50'
                  : isLight
                  ? 'border-transparent hover:bg-zinc-100'
                  : 'border-transparent hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-2">
                <button
                  title="Cycle tag color"
                  onClick={(e) => {
                    e.stopPropagation();
                    const idx = BOARD_TAG_COLORS.indexOf(b.tagColor);
                    const next = BOARD_TAG_COLORS[(idx + 1) % BOARD_TAG_COLORS.length];
                    onTagBoard(b.id, next);
                  }}
                  className="w-2.5 h-2.5 rounded-full shrink-0 hover:scale-125 transition-transform"
                  style={{ backgroundColor: b.tagColor }}
                />

                {editingId === b.id ? (
                  <div className="flex-1 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      autoFocus
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(b.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className={`flex-1 min-w-0 text-xs px-1.5 py-0.5 rounded outline-none border ${
                        isLight ? 'bg-white border-zinc-300' : 'bg-zinc-900 border-white/20'
                      }`}
                    />
                    <button
                      onClick={() => commitRename(b.id)}
                      className="p-0.5 text-emerald-400 hover:bg-emerald-500/20 rounded"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="flex-1 text-xs font-medium truncate">{b.name}</span>
                )}

                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    title="Rename"
                    onClick={(e) => {
                      e.stopPropagation();
                      startRename(b);
                    }}
                    className="p-1 rounded hover:bg-white/10"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    title="Duplicate"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateBoard(b.id);
                    }}
                    className="p-1 rounded hover:bg-white/10"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  {boards.length > 1 && (
                    <button
                      title="Delete Board"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBoard(b.id);
                      }}
                      className="p-1 rounded hover:bg-rose-500/20 hover:text-rose-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-1 pl-4 text-[10px] opacity-50 flex items-center gap-2">
                <span>{b.notes.length} notes</span>
                <span>•</span>
                <span>{b.elements.length} strokes</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Offline Backup Footer */}
      <div
        className={`p-3 border-t grid grid-cols-2 gap-2 ${
          isLight ? 'border-zinc-200' : 'border-white/10'
        }`}
      >
        <button
          onClick={onExportJSON}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-colors ${
            isLight
              ? 'border-zinc-200 hover:bg-zinc-100'
              : 'border-white/10 hover:bg-white/10'
          }`}
        >
          <Download className="w-3.5 h-3.5" /> Export .JSON
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-colors ${
            isLight
              ? 'border-zinc-200 hover:bg-zinc-100'
              : 'border-white/10 hover:bg-white/10'
          }`}
        >
          <Upload className="w-3.5 h-3.5" /> Import .JSON
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportJSON(file);
            e.target.value = '';
          }}
        />
      </div>
    </aside>
  );
};
