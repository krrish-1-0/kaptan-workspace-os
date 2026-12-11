import React, { useState } from 'react';
import {
  MousePointer2,
  Type,
  PenTool,
  Highlighter,
  Shapes,
  Eraser,
  Hand,
  Sparkles,
  Square,
  Circle,
  Triangle,
  Diamond,
  Minus,
  ArrowUpRight,
  Spline,
  StickyNote,
  Copy,
  Trash2,
  ArrowUpToLine,
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { BLACKBOARD_PALETTE } from '../constants/themes';
import type { BrushType, EraserMode, ShapeType, ToolId } from '../types/board';

interface BottomDockProps {
  isLight: boolean;
  activeTool: ToolId;
  brushType: BrushType;
  shapeType: ShapeType;
  eraserMode: EraserMode;
  strokeColor: string;
  strokeSize: number;
  strokeOpacity: number;
  hasSelection: boolean;
  onSelectTool: (tool: ToolId) => void;
  onChangeBrush: (brush: BrushType) => void;
  onChangeShape: (shape: ShapeType) => void;
  onChangeEraserMode: (mode: EraserMode) => void;
  onChangeColor: (color: string) => void;
  onChangeSize: (size: number) => void;
  onChangeOpacity: (opacity: number) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onBringToFrontSelected: () => void;
  onSendToBackSelected: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  isLight,
  activeTool,
  brushType,
  shapeType,
  eraserMode,
  strokeColor,
  strokeSize,
  strokeOpacity,
  hasSelection,
  onSelectTool,
  onChangeBrush,
  onChangeShape,
  onChangeEraserMode,
  onChangeColor,
  onChangeSize,
  onChangeOpacity,
  onDuplicateSelected,
  onDeleteSelected,
  onBringToFrontSelected,
  onSendToBackSelected,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const glassCls = isLight
    ? 'bg-white/88 border-zinc-200/90 text-zinc-800 shadow-zinc-900/15'
    : 'bg-zinc-950/82 border-white/14 text-zinc-100 shadow-black/80';

  const tools: { id: ToolId; label: string; key: string; icon: React.ReactNode }[] = [
    { id: 'select', label: 'Select', key: 'V', icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'text', label: 'Note', key: 'T', icon: <Type className="w-4 h-4" /> },
    { id: 'pen', label: 'Pen / Chalk', key: 'P', icon: <PenTool className="w-4 h-4" /> },
    { id: 'highlighter', label: 'Marker', key: 'M', icon: <Highlighter className="w-4 h-4" /> },
    { id: 'shape', label: 'Shapes', key: 'S', icon: <Shapes className="w-4 h-4" /> },
    { id: 'eraser', label: 'Eraser', key: 'E', icon: <Eraser className="w-4 h-4" /> },
    { id: 'hand', label: 'Pan', key: 'H', icon: <Hand className="w-4 h-4" /> },
    { id: 'laser', label: 'Laser', key: 'L', icon: <Sparkles className="w-4 h-4" /> },
  ];

  const shapes: { id: ShapeType; label: string; icon: React.ReactNode }[] = [
    { id: 'rect', label: 'Rectangle', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'ellipse', label: 'Circle / Ellipse', icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'triangle', label: 'Triangle', icon: <Triangle className="w-3.5 h-3.5" /> },
    { id: 'diamond', label: 'Diamond', icon: <Diamond className="w-3.5 h-3.5" /> },
    { id: 'line', label: 'Line', icon: <Minus className="w-3.5 h-3.5" /> },
    { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
    { id: 'curved-arrow', label: 'Curved Arrow', icon: <Spline className="w-3.5 h-3.5" /> },
    { id: 'sticky', label: 'Sticky Box', icon: <StickyNote className="w-3.5 h-3.5" /> },
  ];

  const showDrawingControls =
    activeTool === 'pen' || activeTool === 'highlighter' || activeTool === 'shape';

  if (collapsed) {
    return (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40">
        <button
          onClick={() => setCollapsed(false)}
          className={`px-3 py-1.5 rounded-full border backdrop-blur-xl shadow-lg flex items-center gap-1.5 text-xs font-medium ${glassCls}`}
        >
          <span>Tools</span>
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 max-w-[96vw]">
      {/* Contextual Sub-Bar */}
      {(showDrawingControls || activeTool === 'eraser' || (activeTool === 'select' && hasSelection)) && (
        <div
          className={`px-3 py-2 rounded-2xl border backdrop-blur-xl shadow-xl flex flex-wrap items-center justify-center gap-2.5 text-xs ${glassCls}`}
        >
          {/* Brush type */}
          {activeTool === 'pen' && (
            <div className="flex items-center gap-1">
              {(
                [
                  ['gel', 'Gel Pen'],
                  ['chalk', 'Chalk'],
                ] as [BrushType, string][]
              ).map(([bid, label]) => (
                <button
                  key={bid}
                  onClick={() => onChangeBrush(bid)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                    brushType === bid
                      ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-400/40'
                      : isLight
                      ? 'hover:bg-zinc-200/70'
                      : 'hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Shape selector */}
          {activeTool === 'shape' && (
            <div className="flex items-center gap-0.5">
              {shapes.map((sh) => (
                <button
                  key={sh.id}
                  title={sh.label}
                  onClick={() => onChangeShape(sh.id)}
                  className={`p-1.5 rounded-lg transition-colors ${
                    shapeType === sh.id
                      ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-400/40'
                      : isLight
                      ? 'hover:bg-zinc-200/70'
                      : 'hover:bg-white/10'
                  }`}
                >
                  {sh.icon}
                </button>
              ))}
            </div>
          )}

          {/* Eraser mode */}
          {activeTool === 'eraser' && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => onChangeEraserMode('stroke')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                  eraserMode === 'stroke'
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-400/40'
                    : 'hover:bg-white/10'
                }`}
              >
                Stroke Eraser
              </button>
              <button
                onClick={() => onChangeEraserMode('precision')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                  eraserMode === 'precision'
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-400/40'
                    : 'hover:bg-white/10'
                }`}
              >
                Precision Eraser
              </button>
              {eraserMode === 'precision' && (
                <div className="flex items-center gap-1.5 pl-1">
                  <span className="text-[10px] opacity-60">Size</span>
                  <input
                    type="range"
                    min={4}
                    max={40}
                    value={strokeSize}
                    onChange={(e) => onChangeSize(Number(e.target.value))}
                    className="w-20 accent-rose-400"
                  />
                </div>
              )}
            </div>
          )}

          {/* Palette + Size + Opacity */}
          {showDrawingControls && (
            <>
              <div className={`w-px h-4 ${isLight ? 'bg-zinc-300' : 'bg-white/15'}`} />
              <div className="flex items-center gap-1">
                {BLACKBOARD_PALETTE.map((c) => (
                  <button
                    key={c}
                    onClick={() => onChangeColor(c)}
                    className={`w-4 h-4 rounded-full border transition-transform hover:scale-115 ${
                      strokeColor.toLowerCase() === c.toLowerCase()
                        ? 'ring-2 ring-cyan-400 scale-115 border-white'
                        : 'border-white/25'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <label
                  title="Custom HEX Color"
                  className="w-5 h-5 rounded-full border border-white/30 overflow-hidden cursor-pointer ml-0.5 flex items-center justify-center"
                  style={{
                    background:
                      'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)',
                  }}
                >
                  <input
                    type="color"
                    value={strokeColor}
                    onChange={(e) => onChangeColor(e.target.value)}
                    className="opacity-0 w-0 h-0"
                  />
                </label>
              </div>

              <div className={`w-px h-4 ${isLight ? 'bg-zinc-300' : 'bg-white/15'}`} />

              <div className="flex items-center gap-1.5 sm:gap-2">
                <div className="flex items-center gap-1" title="Quick Stroke Sizes">
                  {[2, 4, 8, 16].map((preset) => (
                    <button
                      key={preset}
                      onClick={() => onChangeSize(preset)}
                      className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                        strokeSize === preset
                          ? 'bg-cyan-500/25 ring-1 ring-cyan-400'
                          : isLight
                          ? 'hover:bg-zinc-200/70'
                          : 'hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="rounded-full"
                        style={{
                          width: Math.max(3, Math.min(14, preset)),
                          height: Math.max(3, Math.min(14, preset)),
                          backgroundColor: strokeColor,
                        }}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={1}
                  max={40}
                  value={strokeSize}
                  onChange={(e) => onChangeSize(Number(e.target.value))}
                  className="w-16 sm:w-20 accent-cyan-400"
                />
                <span className="hidden sm:inline text-[10px] opacity-60 w-8">
                  {Math.round(strokeOpacity * 100)}%
                </span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round(strokeOpacity * 100)}
                  onChange={(e) => onChangeOpacity(Number(e.target.value) / 100)}
                  className="hidden sm:block w-14 accent-cyan-400"
                />
              </div>
            </>
          )}

          {/* Selection Object Controls */}
          {activeTool === 'select' && hasSelection && (
            <div className="flex items-center gap-1">
              <button
                onClick={onBringToFrontSelected}
                className="px-2 py-1 rounded-lg hover:bg-white/10 flex items-center gap-1 text-[11px]"
              >
                <ArrowUpToLine className="w-3.5 h-3.5" /> Front
              </button>
              <button
                onClick={onSendToBackSelected}
                className="px-2 py-1 rounded-lg hover:bg-white/10 flex items-center gap-1 text-[11px]"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" /> Back
              </button>
              <button
                onClick={onDuplicateSelected}
                className="px-2 py-1 rounded-lg hover:bg-white/10 flex items-center gap-1 text-[11px]"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </button>
              <button
                onClick={onDeleteSelected}
                className="px-2 py-1 rounded-lg hover:bg-rose-500/20 text-rose-400 flex items-center gap-1 text-[11px]"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Tool Dock */}
      <div
        className={`max-w-[calc(100vw-16px)] overflow-x-auto px-1.5 sm:px-2 py-1.5 rounded-2xl border backdrop-blur-2xl shadow-2xl flex items-center gap-0.5 sm:gap-1 ${glassCls}`}
      >
        {tools.map((t) => {
          const active = activeTool === t.id;
          return (
            <button
              key={t.id}
              title={`${t.label} (${t.key})`}
              onClick={() => onSelectTool(t.id)}
              className={`relative shrink-0 px-2 sm:px-2.5 py-2 rounded-xl flex items-center gap-1.5 text-xs font-medium transition-all ${
                active
                  ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-400/45 shadow-[0_0_16px_rgba(0,240,255,0.2)]'
                  : isLight
                  ? 'hover:bg-zinc-200/70 text-zinc-700'
                  : 'hover:bg-white/10 text-zinc-300'
              }`}
            >
              {t.icon}
              <span className="hidden md:inline text-[11px]">{t.label}</span>
              <span className="hidden sm:inline text-[9px] opacity-45 font-mono">{t.key}</span>
            </button>
          );
        })}

        <div className={`w-px h-5 mx-0.5 ${isLight ? 'bg-zinc-300' : 'bg-white/12'}`} />

        <button
          title="Collapse Dock"
          onClick={() => setCollapsed(true)}
          className={`p-2 rounded-xl ${isLight ? 'hover:bg-zinc-200/70' : 'hover:bg-white/10'}`}
        >
          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
        </button>
      </div>
    </div>
  );
};
