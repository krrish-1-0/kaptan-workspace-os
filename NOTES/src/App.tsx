import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOARD_THEMES, NOTE_THEMES } from './constants/themes';
import { BoardSidebar } from './components/BoardSidebar';
import { BottomDock } from './components/BottomDock';
import { NavigationHUD } from './components/NavigationHUD';
import { NoteCardView } from './components/NoteCardView';
import { RichTextToolbar } from './components/RichTextToolbar';
import { TopBar } from './components/TopBar';
import type {
  Board,
  BrushType,
  Camera,
  DrawingElement,
  EraserMode,
  GridStyle,
  HistorySnapshot,
  LaserTrailPoint,
  NoteCard,
  NoteThemeId,
  SelectionState,
  ShapeType,
  StrokePoint,
  ThemeId,
  ToolId,
} from './types/board';
import {
  computeBoundsFromPoints,
  drawBoardBackground,
  drawElement,
  drawLaserTrail,
  getContentBounds,
  getSelectionBounds,
  hitTestElement,
  precisionEraseElements,
  translateElement,
} from './utils/drawingEngine';
import {
  copyBoardAsImage,
  downloadBoardAsPNG,
  exportBoardAsPDF,
} from './utils/exportBoard';
import { notesToMarkdown } from './utils/markdown';
import {
  createBlankBoard,
  deleteBoardFromStorage,
  exportWorkspaceJSON,
  generateId,
  loadWorkspace,
  saveActiveBoardId,
  saveBoard,
  saveWorkspaceFallback,
  type WorkspaceExport,
} from './utils/storage';

const MAX_HISTORY = 60;

export function App() {
  const [boards, setBoards] = useState<Board[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string>('');
  const [loaded, setLoaded] = useState(false);
  const [savedStatus, setSavedStatus] = useState<'saved' | 'saving'>('saved');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Tool state
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [brushType, setBrushType] = useState<BrushType>('gel');
  const [shapeType, setShapeType] = useState<ShapeType>('arrow');
  const [eraserMode, setEraserMode] = useState<EraserMode>('stroke');
  const [strokeColor, setStrokeColor] = useState<string>('#00F0FF');
  const [strokeSize, setStrokeSize] = useState<number>(3);
  const [strokeOpacity, setStrokeOpacity] = useState<number>(1);

  // Selection & Editing
  const [selection, setSelection] = useState<SelectionState>({ elementIds: [], noteIds: [] });
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  // History per active board
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  // Viewport size
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  }, []);

  // Refs for 60fps canvas rendering
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeElementRef = useRef<DrawingElement | null>(null);
  const marqueeRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const laserTrailRef = useRef<LaserTrailPoint[]>([]);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number; midX: number; midY: number } | null>(
    null
  );

  const activeBoard = useMemo(
    () => boards.find((b) => b.id === activeBoardId) ?? boards[0] ?? null,
    [boards, activeBoardId]
  );

  // Load workspace on mount
  useEffect(() => {
    loadWorkspace().then(({ boards: b, activeBoardId: aid }) => {
      setBoards(b);
      setActiveBoardId(aid);
      setLoaded(true);
    });
  }, []);

  // Window resize
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Debounced auto-save to IndexedDB + localStorage fallback
  useEffect(() => {
    if (!loaded || !activeBoard) return;
    setSavedStatus('saving');
    const timer = window.setTimeout(async () => {
      await saveBoard(activeBoard);
      await saveActiveBoardId(activeBoard.id);
      saveWorkspaceFallback(boards, activeBoard.id);
      setSavedStatus('saved');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [boards, activeBoard, loaded]);

  const updateActiveBoard = useCallback(
    (updater: (board: Board) => Board) => {
      setBoards((prev) =>
        prev.map((b) => (b.id === activeBoardId ? updater({ ...b, updatedAt: Date.now() }) : b))
      );
    },
    [activeBoardId]
  );

  const pushHistory = useCallback(
    (board: Board) => {
      setUndoStack((prev) => [
        ...prev.slice(-(MAX_HISTORY - 1)),
        {
          elements: structuredClone(board.elements),
          notes: structuredClone(board.notes),
        },
      ]);
      setRedoStack([]);
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (!activeBoard || undoStack.length === 0) return;
    const prevSnap = undoStack[undoStack.length - 1];
    const currentSnap: HistorySnapshot = {
      elements: structuredClone(activeBoard.elements),
      notes: structuredClone(activeBoard.notes),
    };
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, currentSnap]);
    updateActiveBoard((b) => ({ ...b, elements: prevSnap.elements, notes: prevSnap.notes }));
    setSelection({ elementIds: [], noteIds: [] });
  }, [activeBoard, undoStack, updateActiveBoard]);

  const handleRedo = useCallback(() => {
    if (!activeBoard || redoStack.length === 0) return;
    const nextSnap = redoStack[redoStack.length - 1];
    const currentSnap: HistorySnapshot = {
      elements: structuredClone(activeBoard.elements),
      notes: structuredClone(activeBoard.notes),
    };
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, currentSnap]);
    updateActiveBoard((b) => ({ ...b, elements: nextSnap.elements, notes: nextSnap.notes }));
    setSelection({ elementIds: [], noteIds: [] });
  }, [activeBoard, redoStack, updateActiveBoard]);

  const getNextZIndex = useCallback((board: Board) => {
    let maxZ = 1;
    for (const el of board.elements) maxZ = Math.max(maxZ, el.zIndex);
    for (const n of board.notes) maxZ = Math.max(maxZ, n.zIndex);
    return maxZ + 1;
  }, []);

  const spawnNoteAt = useCallback(
    (wx: number, wy: number, theme: NoteThemeId = 'cyan') => {
      if (!activeBoard) return;
      pushHistory(activeBoard);
      const now = Date.now();
      const cardW = Math.min(310, Math.max(240, viewport.w - 36));
      const newNote: NoteCard = {
        id: generateId('note'),
        x: Math.round(wx),
        y: Math.round(wy),
        width: cardW,
        height: 210,
        theme,
        title: `${NOTE_THEMES[theme].label} Note`,
        contentHtml: `<p>Start typing your rich-text notes here...</p>`,
        zIndex: getNextZIndex(activeBoard),
        createdAt: now,
        updatedAt: now,
      };
      updateActiveBoard((b) => ({ ...b, notes: [...b.notes, newNote] }));
      setSelection({ elementIds: [], noteIds: [newNote.id] });
      setEditingNoteId(newNote.id);
      setActiveTool('select');
    },
    [activeBoard, getNextZIndex, pushHistory, updateActiveBoard, viewport.w]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!activeBoard) return;
    if (selection.elementIds.length === 0 && selection.noteIds.length === 0) return;
    pushHistory(activeBoard);

    let nextZ = getNextZIndex(activeBoard);
    const newElIds: string[] = [];
    const newNoteIds: string[] = [];

    const dupEls = activeBoard.elements
      .filter((el) => selection.elementIds.includes(el.id))
      .map((el) => {
        const id = generateId('el');
        newElIds.push(id);
        return { ...translateElement(el, 28, 28), id, zIndex: nextZ++ };
      });

    const dupNotes = activeBoard.notes
      .filter((n) => selection.noteIds.includes(n.id))
      .map((n) => {
        const id = generateId('note');
        newNoteIds.push(id);
        return {
          ...n,
          id,
          x: n.x + 28,
          y: n.y + 28,
          zIndex: nextZ++,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
      });

    updateActiveBoard((b) => ({
      ...b,
      elements: [...b.elements, ...dupEls],
      notes: [...b.notes, ...dupNotes],
    }));
    setSelection({ elementIds: newElIds, noteIds: newNoteIds });
  }, [activeBoard, getNextZIndex, pushHistory, selection, updateActiveBoard]);

  const handleDeleteSelected = useCallback(() => {
    if (!activeBoard) return;
    if (selection.elementIds.length === 0 && selection.noteIds.length === 0) return;
    pushHistory(activeBoard);
    updateActiveBoard((b) => ({
      ...b,
      elements: b.elements.filter((el) => !selection.elementIds.includes(el.id)),
      notes: b.notes.filter((n) => !selection.noteIds.includes(n.id)),
    }));
    setSelection({ elementIds: [], noteIds: [] });
  }, [activeBoard, pushHistory, selection, updateActiveBoard]);

  const handleBringToFrontSelected = useCallback(() => {
    if (!activeBoard) return;
    pushHistory(activeBoard);
    let nextZ = getNextZIndex(activeBoard);
    updateActiveBoard((b) => ({
      ...b,
      elements: b.elements.map((el) =>
        selection.elementIds.includes(el.id) ? { ...el, zIndex: nextZ++ } : el
      ),
      notes: b.notes.map((n) =>
        selection.noteIds.includes(n.id) ? { ...n, zIndex: nextZ++ } : n
      ),
    }));
  }, [activeBoard, getNextZIndex, pushHistory, selection, updateActiveBoard]);

  const handleSendToBackSelected = useCallback(() => {
    if (!activeBoard) return;
    pushHistory(activeBoard);
    updateActiveBoard((b) => ({
      ...b,
      elements: b.elements.map((el) =>
        selection.elementIds.includes(el.id) ? { ...el, zIndex: 1 } : { ...el, zIndex: el.zIndex + 1 }
      ),
      notes: b.notes.map((n) =>
        selection.noteIds.includes(n.id) ? { ...n, zIndex: 1 } : { ...n, zIndex: n.zIndex + 1 }
      ),
    }));
  }, [activeBoard, pushHistory, selection, updateActiveBoard]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement)?.tagName?.toLowerCase();
      const isTyping =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        (document.activeElement as HTMLElement)?.isContentEditable;

      if (e.code === 'Space' && !isTyping) {
        e.preventDefault();
        setSpacePressed(true);
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (isTyping) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (isTyping) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && !isTyping) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }

      if (isTyping) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelected();
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'v') setActiveTool('select');
      else if (k === 't') setActiveTool('text');
      else if (k === 'p') setActiveTool('pen');
      else if (k === 'm') setActiveTool('highlighter');
      else if (k === 's') setActiveTool('shape');
      else if (k === 'e') setActiveTool('eraser');
      else if (k === 'h') setActiveTool('hand');
      else if (k === 'l') setActiveTool('laser');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleDeleteSelected, handleDuplicateSelected, handleRedo, handleUndo]);

  // 60fps Canvas Render Loop
  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (canvas && activeBoard) {
        const dpr = window.devicePixelRatio || 1;
        const targetW = Math.floor(viewport.w * dpr);
        const targetH = Math.floor(viewport.h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // 1. Background & Grid
          drawBoardBackground(
            ctx,
            viewport.w,
            viewport.h,
            activeBoard.camera,
            activeBoard.theme,
            activeBoard.gridStyle
          );

          // 2. World Transform
          ctx.save();
          ctx.translate(activeBoard.camera.x, activeBoard.camera.y);
          ctx.scale(activeBoard.camera.zoom, activeBoard.camera.zoom);

          const sorted = [...activeBoard.elements].sort((a, b) => a.zIndex - b.zIndex);
          for (const el of sorted) {
            drawElement(ctx, el);
          }

          if (activeElementRef.current) {
            drawElement(ctx, activeElementRef.current);
          }

          // Laser pointer trail
          if (laserTrailRef.current.length > 0) {
            const now = Date.now();
            laserTrailRef.current = laserTrailRef.current.filter((p) => now - p.createdAt < 1100);
            drawLaserTrail(ctx, laserTrailRef.current);
          }

          // Selection outline
          const selBox = getSelectionBounds(activeBoard.elements, activeBoard.notes, selection);
          if (selBox && selection.elementIds.length > 0) {
            ctx.save();
            ctx.strokeStyle = '#00F0FF';
            ctx.lineWidth = 1.5 / activeBoard.camera.zoom;
            ctx.setLineDash([6 / activeBoard.camera.zoom, 4 / activeBoard.camera.zoom]);
            ctx.strokeRect(selBox.x - 4, selBox.y - 4, selBox.w + 8, selBox.h + 8);
            ctx.restore();
          }

          // Marquee selection box
          if (marqueeRef.current) {
            const m = marqueeRef.current;
            const x = Math.min(m.x1, m.x2);
            const y = Math.min(m.y1, m.y2);
            const w = Math.abs(m.x2 - m.x1);
            const h = Math.abs(m.y2 - m.y1);
            ctx.save();
            ctx.fillStyle = 'rgba(0, 240, 255, 0.1)';
            ctx.strokeStyle = '#00F0FF';
            ctx.lineWidth = 1.2 / activeBoard.camera.zoom;
            ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
            ctx.restore();
          }

          ctx.restore();
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [activeBoard, selection, viewport]);

  // Screen <-> World helpers
  const screenToWorld = useCallback(
    (sx: number, sy: number, cam: Camera) => ({
      x: (sx - cam.x) / cam.zoom,
      y: (sy - cam.y) / cam.zoom,
    }),
    []
  );

  // Wheel Zoom & Pan
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!activeBoard) return;
      e.preventDefault();
      const cam = activeBoard.camera;

      if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        // Smooth zoom centered on cursor
        const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
        const nextZoom = Math.max(0.1, Math.min(4.0, cam.zoom * zoomFactor));
        const wx = (e.clientX - cam.x) / cam.zoom;
        const wy = (e.clientY - cam.y) / cam.zoom;
        const nextX = e.clientX - wx * nextZoom;
        const nextY = e.clientY - wy * nextZoom;

        updateActiveBoard((b) => ({
          ...b,
          camera: { x: nextX, y: nextY, zoom: nextZoom },
        }));
      } else {
        updateActiveBoard((b) => ({
          ...b,
          camera: { ...b.camera, x: b.camera.x - e.deltaX, y: b.camera.y - e.deltaY },
        }));
      }
    },
    [activeBoard, updateActiveBoard]
  );

  // Canvas Pointer Interactions
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeBoard) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Multi-touch two-finger pinch/pan
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = {
        dist,
        zoom: activeBoard.camera.zoom,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
      };
      activeElementRef.current = null;
      return;
    }

    const isPanning =
      e.button === 1 || e.button === 2 || spacePressed || activeTool === 'hand';

    if (isPanning) {
      e.currentTarget.setPointerCapture(e.pointerId);
      let lastX = e.clientX;
      let lastY = e.clientY;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - lastX;
        const dy = ev.clientY - lastY;
        lastX = ev.clientX;
        lastY = ev.clientY;
        updateActiveBoard((b) => ({
          ...b,
          camera: { ...b.camera, x: b.camera.x + dx, y: b.camera.y + dy },
        }));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    if (e.button !== 0) return;
    const world = screenToWorld(e.clientX, e.clientY, activeBoard.camera);

    // Text tool click -> spawn note
    if (activeTool === 'text') {
      spawnNoteAt(world.x - 155, world.y - 40, 'cyan');
      return;
    }

    // Laser pointer
    if (activeTool === 'laser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      laserTrailRef.current.push({ x: world.x, y: world.y, createdAt: Date.now() });

      const onMove = (ev: PointerEvent) => {
        const w = screenToWorld(ev.clientX, ev.clientY, activeBoard.camera);
        laserTrailRef.current.push({ x: w.x, y: w.y, createdAt: Date.now() });
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Eraser tool
    if (activeTool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      let historyPushed = false;
      let workingElements = activeBoard.elements;

      const eraseAt = (wx: number, wy: number) => {
        if (eraserMode === 'stroke') {
          const hit = [...workingElements]
            .reverse()
            .find((el) => hitTestElement(el, wx, wy, 10 / activeBoard.camera.zoom));
          if (hit) {
            if (!historyPushed) {
              pushHistory(activeBoard);
              historyPushed = true;
            }
            workingElements = workingElements.filter((el) => el.id !== hit.id);
            updateActiveBoard((b) => ({ ...b, elements: workingElements }));
          }
        } else {
          const res = precisionEraseElements(
            workingElements,
            wx,
            wy,
            strokeSize / activeBoard.camera.zoom
          );
          if (res.changed) {
            if (!historyPushed) {
              pushHistory(activeBoard);
              historyPushed = true;
            }
            workingElements = res.nextElements;
            updateActiveBoard((b) => ({ ...b, elements: workingElements }));
          }
        }
      };

      eraseAt(world.x, world.y);

      const onMove = (ev: PointerEvent) => {
        const w = screenToWorld(ev.clientX, ev.clientY, activeBoard.camera);
        eraseAt(w.x, w.y);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Pen / Highlighter
    if (activeTool === 'pen' || activeTool === 'highlighter') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const startPt: StrokePoint = {
        x: world.x,
        y: world.y,
        pressure: e.pressure || 0.5,
        t: Date.now(),
      };
      const el: DrawingElement = {
        id: generateId('el'),
        kind: 'stroke',
        brushType: activeTool === 'highlighter' ? 'highlighter' : brushType,
        points: [startPt],
        x: world.x,
        y: world.y,
        w: 1,
        h: 1,
        color: strokeColor,
        size: strokeSize,
        opacity: strokeOpacity,
        zIndex: getNextZIndex(activeBoard),
        createdAt: Date.now(),
      };
      activeElementRef.current = el;

      const onMove = (ev: PointerEvent) => {
        if (!activeElementRef.current) return;
        const w = screenToWorld(ev.clientX, ev.clientY, activeBoard.camera);
        const pts = activeElementRef.current.points;
        const last = pts[pts.length - 1];
        if (Math.hypot(w.x - last.x, w.y - last.y) < 1.5) return;
        pts.push({
          x: w.x,
          y: w.y,
          pressure: ev.pressure || 0.5,
          t: Date.now(),
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const finished = activeElementRef.current;
        activeElementRef.current = null;
        if (finished) {
          const b = computeBoundsFromPoints(finished.points, finished.size);
          finished.x = b.x;
          finished.y = b.y;
          finished.w = b.w;
          finished.h = b.h;
          pushHistory(activeBoard);
          updateActiveBoard((board) => ({
            ...board,
            elements: [...board.elements, finished],
          }));
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Shapes & Smart Arrows
    if (activeTool === 'shape') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const startX = world.x;
      const startY = world.y;
      const el: DrawingElement = {
        id: generateId('el'),
        kind: 'shape',
        shapeType,
        points: [
          { x: startX, y: startY },
          { x: startX, y: startY },
        ],
        x: startX,
        y: startY,
        w: 0,
        h: 0,
        color: strokeColor,
        size: strokeSize,
        opacity: strokeOpacity,
        zIndex: getNextZIndex(activeBoard),
        createdAt: Date.now(),
      };
      activeElementRef.current = el;

      const onMove = (ev: PointerEvent) => {
        if (!activeElementRef.current) return;
        const w = screenToWorld(ev.clientX, ev.clientY, activeBoard.camera);
        activeElementRef.current.points[1] = { x: w.x, y: w.y };
        activeElementRef.current.w = w.x - startX;
        activeElementRef.current.h = w.y - startY;
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const finished = activeElementRef.current;
        activeElementRef.current = null;
        if (finished && (Math.abs(finished.w) > 4 || Math.abs(finished.h) > 4)) {
          if (
            finished.shapeType !== 'line' &&
            finished.shapeType !== 'arrow' &&
            finished.shapeType !== 'curved-arrow'
          ) {
            finished.x = Math.min(startX, startX + finished.w);
            finished.y = Math.min(startY, startY + finished.h);
            finished.w = Math.abs(finished.w);
            finished.h = Math.abs(finished.h);
          }
          pushHistory(activeBoard);
          updateActiveBoard((board) => ({
            ...board,
            elements: [...board.elements, finished],
          }));
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Select Tool: hit test elements or drag-move or marquee multi-select
    if (activeTool === 'select') {
      setEditingNoteId(null);
      const hitEl = [...activeBoard.elements]
        .sort((a, b) => b.zIndex - a.zIndex)
        .find((el) => hitTestElement(el, world.x, world.y, 8 / activeBoard.camera.zoom));

      if (hitEl) {
        const alreadySelected = selection.elementIds.includes(hitEl.id);
        const activeIds = alreadySelected
          ? selection.elementIds
          : e.shiftKey
          ? [...selection.elementIds, hitEl.id]
          : [hitEl.id];

        if (!alreadySelected) {
          setSelection({
            elementIds: activeIds,
            noteIds: e.shiftKey ? selection.noteIds : [],
          });
        }

        e.currentTarget.setPointerCapture(e.pointerId);
        let lastX = world.x;
        let lastY = world.y;
        let moved = false;
        pushHistory(activeBoard);

        const onMove = (ev: PointerEvent) => {
          const w = screenToWorld(ev.clientX, ev.clientY, activeBoard.camera);
          const dx = w.x - lastX;
          const dy = w.y - lastY;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) moved = true;
          lastX = w.x;
          lastY = w.y;

          updateActiveBoard((b) => ({
            ...b,
            elements: b.elements.map((el) =>
              activeIds.includes(el.id) ? translateElement(el, dx, dy) : el
            ),
            notes: b.notes.map((n) =>
              selection.noteIds.includes(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n
            ),
          }));
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          if (!moved) {
            setUndoStack((s) => s.slice(0, -1));
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return;
      }

      // Empty space -> Marquee Selection
      setSelection({ elementIds: [], noteIds: [] });
      marqueeRef.current = { x1: world.x, y1: world.y, x2: world.x, y2: world.y };
      e.currentTarget.setPointerCapture(e.pointerId);

      const onMove = (ev: PointerEvent) => {
        if (!marqueeRef.current) return;
        const w = screenToWorld(ev.clientX, ev.clientY, activeBoard.camera);
        marqueeRef.current.x2 = w.x;
        marqueeRef.current.y2 = w.y;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const m = marqueeRef.current;
        marqueeRef.current = null;
        if (!m) return;

        const minX = Math.min(m.x1, m.x2);
        const minY = Math.min(m.y1, m.y2);
        const maxX = Math.max(m.x1, m.x2);
        const maxY = Math.max(m.y1, m.y2);

        if (maxX - minX < 5 && maxY - minY < 5) return;

        const elIds = activeBoard.elements
          .filter(
            (el) =>
              el.x + el.w >= minX &&
              el.x <= maxX &&
              el.y + el.h >= minY &&
              el.y <= maxY
          )
          .map((el) => el.id);

        const nIds = activeBoard.notes
          .filter(
            (n) =>
              n.x + n.width >= minX &&
              n.x <= maxX &&
              n.y + n.height >= minY &&
              n.y <= maxY
          )
          .map((n) => n.id);

        setSelection({ elementIds: elIds, noteIds: nIds });
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeBoard) return;
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const scale = dist / (pinchStartRef.current.dist || 1);
      const nextZoom = Math.max(0.1, Math.min(4.0, pinchStartRef.current.zoom * scale));
      const cam = activeBoard.camera;
      const wx = (pinchStartRef.current.midX - cam.x) / cam.zoom;
      const wy = (pinchStartRef.current.midY - cam.y) / cam.zoom;

      updateActiveBoard((b) => ({
        ...b,
        camera: {
          x: midX - wx * nextZoom,
          y: midY - wy * nextZoom,
          zoom: nextZoom,
        },
      }));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activeBoard) return;
    if (activeTool !== 'select' && activeTool !== 'text') return;
    const world = screenToWorld(e.clientX, e.clientY, activeBoard.camera);
    spawnNoteAt(world.x - 155, world.y - 40, 'cyan');
  };

  // Navigation HUD actions
  const handleZoomStep = (delta: number) => {
    if (!activeBoard) return;
    const cam = activeBoard.camera;
    const nextZoom = Math.max(0.1, Math.min(4.0, cam.zoom + delta));
    const cx = viewport.w / 2;
    const cy = viewport.h / 2;
    const wx = (cx - cam.x) / cam.zoom;
    const wy = (cy - cam.y) / cam.zoom;
    updateActiveBoard((b) => ({
      ...b,
      camera: { x: cx - wx * nextZoom, y: cy - wy * nextZoom, zoom: nextZoom },
    }));
  };

  const handleFitAll = () => {
    if (!activeBoard) return;
    const bounds = getContentBounds(activeBoard.elements, activeBoard.notes);
    if (!bounds) {
      updateActiveBoard((b) => ({ ...b, camera: { x: 0, y: 0, zoom: 1 } }));
      return;
    }
    const pad = 90;
    const zoom = Math.max(
      0.1,
      Math.min(
        1.5,
        Math.min((viewport.w - pad * 2) / bounds.w, (viewport.h - pad * 2) / bounds.h)
      )
    );
    const cx = bounds.x + bounds.w / 2;
    const cy = bounds.y + bounds.h / 2;
    updateActiveBoard((b) => ({
      ...b,
      camera: {
        x: viewport.w / 2 - cx * zoom,
        y: viewport.h / 2 - cy * zoom,
        zoom,
      },
    }));
  };

  const handleResetOrigin = () => {
    if (!activeBoard) return;
    updateActiveBoard((b) => ({ ...b, camera: { x: 0, y: 0, zoom: 1 } }));
  };

  const handleJumpToWorld = (wx: number, wy: number) => {
    if (!activeBoard) return;
    const z = activeBoard.camera.zoom;
    updateActiveBoard((b) => ({
      ...b,
      camera: { x: viewport.w / 2 - wx * z, y: viewport.h / 2 - wy * z, zoom: z },
    }));
  };

  // Board management
  const handleCreateBoard = () => {
    const b = createBlankBoard(`Board ${boards.length + 1}`);
    setBoards((prev) => [b, ...prev]);
    setActiveBoardId(b.id);
    setUndoStack([]);
    setRedoStack([]);
    setSelection({ elementIds: [], noteIds: [] });
  };

  const handleDuplicateBoard = (id: string) => {
    const src = boards.find((b) => b.id === id);
    if (!src) return;
    const copy: Board = {
      ...structuredClone(src),
      id: generateId('board'),
      name: `${src.name} (Copy)`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setBoards((prev) => [copy, ...prev]);
    setActiveBoardId(copy.id);
  };

  const handleDeleteBoard = async (id: string) => {
    if (boards.length <= 1) return;
    await deleteBoardFromStorage(id);
    const remaining = boards.filter((b) => b.id !== id);
    setBoards(remaining);
    if (activeBoardId === id) {
      setActiveBoardId(remaining[0].id);
      setUndoStack([]);
      setRedoStack([]);
    }
  };

  const handleImportJSON = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text) as WorkspaceExport;
      if (!Array.isArray(data.boards) || data.boards.length === 0) {
        showToast('Invalid workspace JSON file');
        return;
      }
      for (const b of data.boards) {
        await saveBoard(b);
      }
      setBoards(data.boards);
      setActiveBoardId(data.activeBoardId || data.boards[0].id);
      showToast(`Imported ${data.boards.length} board(s) ✓`);
    } catch {
      showToast('Failed to parse JSON file');
    }
  };

  if (!loaded || !activeBoard) {
    return (
      <div className="w-screen h-screen bg-black flex items-center justify-center text-cyan-400 text-sm font-medium">
        Loading ObsidianBoard...
      </div>
    );
  }

  const isLight = BOARD_THEMES[activeBoard.theme].isLight;
  const cursorStyle =
    spacePressed || activeTool === 'hand'
      ? 'grab'
      : activeTool === 'select'
      ? 'default'
      : activeTool === 'text'
      ? 'text'
      : 'crosshair';

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none">
      {/* Top Glassmorphic Bar */}
      <TopBar
        boardName={activeBoard.name}
        themeId={activeBoard.theme}
        gridStyle={activeBoard.gridStyle}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        savedStatus={savedStatus}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onRenameBoard={(name) => updateActiveBoard((b) => ({ ...b, name }))}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onChangeTheme={(theme: ThemeId) => {
          updateActiveBoard((b) => ({ ...b, theme }));
          if (theme === 'light' && strokeColor === '#FFFFFF') setStrokeColor('#18181B');
          if (theme !== 'light' && strokeColor === '#18181B') setStrokeColor('#FFFFFF');
        }}
        onChangeGrid={(gridStyle: GridStyle) => updateActiveBoard((b) => ({ ...b, gridStyle }))}
        onAddNote={(nt) => {
          const cam = activeBoard.camera;
          const cx = (viewport.w / 2 - cam.x) / cam.zoom - 155;
          const cy = (viewport.h / 2 - cam.y) / cam.zoom - 105;
          spawnNoteAt(cx, cy, nt);
        }}
        onClearBoard={() => {
          if (activeBoard.elements.length === 0 && activeBoard.notes.length === 0) return;
          pushHistory(activeBoard);
          updateActiveBoard((b) => ({ ...b, elements: [], notes: [] }));
          setSelection({ elementIds: [], noteIds: [] });
          showToast('Board cleared (Ctrl+Z to undo)');
        }}
        onCopyMarkdown={async () => {
          const md = notesToMarkdown(activeBoard.name, activeBoard.notes);
          await navigator.clipboard.writeText(md);
          showToast('Notes copied as Markdown ✓');
        }}
        onCopyImage={async () => {
          try {
            await copyBoardAsImage(activeBoard);
            showToast('Board image copied to clipboard ✓');
          } catch {
            showToast('Clipboard image blocked — use Export PNG');
          }
        }}
        onExportPNG={() => {
          downloadBoardAsPNG(activeBoard, false);
          showToast('High-Res PNG downloaded ✓');
        }}
        onExportPDF={(mode) => {
          exportBoardAsPDF(activeBoard, mode);
          showToast(`Exported ${mode === 'dark' ? 'Blackboard' : 'Print-Light'} PDF ✓`);
        }}
      />

      {/* Rich Text Formatting Bar (when editing a note) */}
      {editingNoteId && (
        <RichTextToolbar
          isLight={isLight}
          onSyncNote={() => {
            const el = document.querySelector(
              `[data-note-id="${editingNoteId}"] .note-editor`
            ) as HTMLElement | null;
            if (el) {
              updateActiveBoard((b) => ({
                ...b,
                notes: b.notes.map((n) =>
                  n.id === editingNoteId
                    ? { ...n, contentHtml: el.innerHTML, updatedAt: Date.now() }
                    : n
                ),
              }));
            }
          }}
        />
      )}

      {/* Collapsible Notebooks Sidebar */}
      <BoardSidebar
        open={sidebarOpen}
        isLight={isLight}
        boards={boards}
        activeBoardId={activeBoard.id}
        onClose={() => setSidebarOpen(false)}
        onSelectBoard={(id) => {
          setActiveBoardId(id);
          setUndoStack([]);
          setRedoStack([]);
          setSelection({ elementIds: [], noteIds: [] });
          setEditingNoteId(null);
        }}
        onCreateBoard={handleCreateBoard}
        onRenameBoard={(id, name) =>
          setBoards((prev) => prev.map((b) => (b.id === id ? { ...b, name } : b)))
        }
        onTagBoard={(id, tagColor) =>
          setBoards((prev) => prev.map((b) => (b.id === id ? { ...b, tagColor } : b)))
        }
        onDuplicateBoard={handleDuplicateBoard}
        onDeleteBoard={handleDeleteBoard}
        onExportJSON={() => {
          exportWorkspaceJSON(boards, activeBoard.id);
          showToast('Workspace .JSON exported ✓');
        }}
        onImportJSON={handleImportJSON}
      />

      {/* 60fps Infinite HTML5 Canvas */}
      <canvas
        ref={canvasRef}
        onWheel={handleWheel}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
        style={{ cursor: cursorStyle, touchAction: 'none' }}
        className="block w-full h-full"
      />

      {/* Synchronized DOM Overlay Layer for Crisp Rich-Text Note Cards */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
          zIndex: 10,
        }}
      >
        <div
          style={{
            transform: `translate(${activeBoard.camera.x}px, ${activeBoard.camera.y}px) scale(${activeBoard.camera.zoom})`,
            transformOrigin: '0 0',
            width: 0,
            height: 0,
          }}
        >
          {activeBoard.notes.map((note) => (
            <NoteCardView
              key={note.id}
              note={note}
              zoom={activeBoard.camera.zoom}
              isLightBoard={isLight}
              isSelected={selection.noteIds.includes(note.id)}
              isEditing={editingNoteId === note.id}
              activeTool={activeTool}
              onSelect={(id, additive) => {
                setSelection((prev) => ({
                  elementIds: additive ? prev.elementIds : [],
                  noteIds: additive
                    ? prev.noteIds.includes(id)
                      ? prev.noteIds
                      : [...prev.noteIds, id]
                    : [id],
                }));
              }}
              onStartEdit={(id) => setEditingNoteId(id)}
              onEndEdit={() => setEditingNoteId((cur) => (cur ? cur : null))}
              onChange={(id, patch, shouldPush) => {
                if (shouldPush) pushHistory(activeBoard);
                updateActiveBoard((b) => ({
                  ...b,
                  notes: b.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
                }));
              }}
              onDragMove={(id, dx, dy) => {
                updateActiveBoard((b) => ({
                  ...b,
                  notes: b.notes.map((n) =>
                    n.id === id || selection.noteIds.includes(n.id)
                      ? { ...n, x: n.x + dx, y: n.y + dy }
                      : n
                  ),
                }));
              }}
              onDragEnd={() => {
                // Saved automatically via debounced effect
              }}
              onDuplicate={(id) => {
                const src = activeBoard.notes.find((n) => n.id === id);
                if (!src) return;
                pushHistory(activeBoard);
                const copy: NoteCard = {
                  ...src,
                  id: generateId('note'),
                  x: src.x + 28,
                  y: src.y + 28,
                  zIndex: getNextZIndex(activeBoard),
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                };
                updateActiveBoard((b) => ({ ...b, notes: [...b.notes, copy] }));
                setSelection({ elementIds: [], noteIds: [copy.id] });
              }}
              onDelete={(id) => {
                pushHistory(activeBoard);
                updateActiveBoard((b) => ({
                  ...b,
                  notes: b.notes.filter((n) => n.id !== id),
                }));
                setSelection((s) => ({
                  ...s,
                  noteIds: s.noteIds.filter((nid) => nid !== id),
                }));
              }}
              onBringToFront={(id) => {
                pushHistory(activeBoard);
                const z = getNextZIndex(activeBoard);
                updateActiveBoard((b) => ({
                  ...b,
                  notes: b.notes.map((n) => (n.id === id ? { ...n, zIndex: z } : n)),
                }));
              }}
              onSendToBack={(id) => {
                pushHistory(activeBoard);
                updateActiveBoard((b) => ({
                  ...b,
                  notes: b.notes.map((n) =>
                    n.id === id ? { ...n, zIndex: 1 } : { ...n, zIndex: n.zIndex + 1 }
                  ),
                }));
              }}
            />
          ))}
        </div>
      </div>

      {/* Bottom Floating Tool Dock */}
      <BottomDock
        isLight={isLight}
        activeTool={activeTool}
        brushType={brushType}
        shapeType={shapeType}
        eraserMode={eraserMode}
        strokeColor={strokeColor}
        strokeSize={strokeSize}
        strokeOpacity={strokeOpacity}
        hasSelection={selection.elementIds.length > 0 || selection.noteIds.length > 0}
        onSelectTool={(t) => {
          setActiveTool(t);
          if (t !== 'select' && t !== 'text') setEditingNoteId(null);
        }}
        onChangeBrush={setBrushType}
        onChangeShape={setShapeType}
        onChangeEraserMode={setEraserMode}
        onChangeColor={setStrokeColor}
        onChangeSize={setStrokeSize}
        onChangeOpacity={setStrokeOpacity}
        onDuplicateSelected={handleDuplicateSelected}
        onDeleteSelected={handleDeleteSelected}
        onBringToFrontSelected={handleBringToFrontSelected}
        onSendToBackSelected={handleSendToBackSelected}
      />

      {/* Bottom-Right Navigation HUD & Minimap */}
      <NavigationHUD
        isLight={isLight}
        camera={activeBoard.camera}
        viewportW={viewport.w}
        viewportH={viewport.h}
        elements={activeBoard.elements}
        notes={activeBoard.notes}
        onZoomStep={handleZoomStep}
        onFitAll={handleFitAll}
        onResetOrigin={handleResetOrigin}
        onJumpToWorld={handleJumpToWorld}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-16 right-4 z-50 px-3.5 py-2 rounded-xl bg-zinc-900/95 border border-cyan-400/40 text-cyan-300 text-xs font-medium shadow-2xl backdrop-blur-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
