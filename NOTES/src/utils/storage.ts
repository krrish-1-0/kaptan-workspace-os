import type { Board } from '../types/board';

const DB_NAME = 'obsidian_board_db';
const DB_VERSION = 1;
const STORE_BOARDS = 'boards';
const STORE_META = 'meta';
const FALLBACK_KEY = 'obsidian_board_workspace_v1';

export interface WorkspaceExport {
  version: 1;
  exportedAt: number;
  activeBoardId: string;
  boards: Board[];
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createStarterBoard(): Board {
  const now = Date.now();
  return {
    id: generateId('board'),
    name: 'Welcome Studio',
    tagColor: '#00F0FF',
    theme: 'pitch-black',
    gridStyle: 'dots',
    camera: { x: 120, y: 90, zoom: 1 },
    elements: [
      {
        id: generateId('el'),
        kind: 'shape',
        shapeType: 'curved-arrow',
        points: [
          { x: 420, y: 170 },
          { x: 540, y: 195 },
        ],
        x: 420,
        y: 170,
        w: 120,
        h: 25,
        color: '#00F0FF',
        size: 3,
        opacity: 0.9,
        zIndex: 1,
        createdAt: now,
      },
      {
        id: generateId('el'),
        kind: 'shape',
        shapeType: 'curved-arrow',
        points: [
          { x: 420, y: 310 },
          { x: 540, y: 405 },
        ],
        x: 420,
        y: 310,
        w: 120,
        h: 95,
        color: '#FFB800',
        size: 3,
        opacity: 0.9,
        zIndex: 2,
        createdAt: now,
      },
    ],
    notes: [
      {
        id: generateId('note'),
        x: 60,
        y: 80,
        width: 350,
        height: 290,
        theme: 'cyan',
        title: 'Main Concept: ObsidianBoard',
        contentHtml: `<h2>Infinite Blackboard + Rich Notes</h2><p>Double-click anywhere to spawn a note, or press <span class="code-inline">P</span> to sketch right next to your cards.</p><ul><li><span style="background-color: rgba(0, 240, 255, 0.32); padding: 1px 4px; border-radius: 4px;">Hybrid 60fps Engine</span> — crisp DOM text + high-DPI canvas</li><li>Press <strong>Space + Drag</strong> or Middle-Click to pan</li></ul><div class="checklist-item"><input type="checkbox" checked /> <span>Try drawing an arrow with <strong>S</strong></span></div><div class="checklist-item"><input type="checkbox" /> <span>Switch themes or grids in the top bar</span></div>`,
        zIndex: 10,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: generateId('note'),
        x: 550,
        y: 70,
        width: 320,
        height: 215,
        theme: 'amber',
        title: 'Key Shortcuts & Formulas',
        contentHtml: `<h3>Instant Tool Switching</h3><p><span class="code-inline">V</span> Select &nbsp; <span class="code-inline">T</span> Note &nbsp; <span class="code-inline">P</span> Pen &nbsp; <span class="code-inline">M</span> Marker</p><p><span class="code-inline">S</span> Shapes &nbsp; <span class="code-inline">E</span> Eraser &nbsp; <span class="code-inline">H</span> Pan &nbsp; <span class="code-inline">L</span> Laser</p><div class="callout-box"><strong>Pro Tip:</strong> Use <span style="background-color: rgba(253, 224, 71, 0.42); padding: 1px 4px; border-radius: 4px;">Ctrl+Z / Ctrl+Y</span> for full undo/redo!</div>`,
        zIndex: 11,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: generateId('note'),
        x: 550,
        y: 325,
        width: 320,
        height: 195,
        theme: 'emerald',
        title: 'Action Steps & Export',
        contentHtml: `<h3>100% Local & Zero-Backend</h3><p>Every stroke and edit auto-saves to <strong>IndexedDB</strong>.</p><ul><li><strong>Copy Notes Text</strong> as clean Markdown</li><li><strong>Copy Board as Image</strong> directly to clipboard</li><li><strong>Export PDF</strong> in Dark or Print-Friendly Light mode</li></ul>`,
        zIndex: 12,
        createdAt: now,
        updatedAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function createBlankBoard(name = 'Untitled Board', tagColor = '#00F0FF'): Board {
  const now = Date.now();
  return {
    id: generateId('board'),
    name,
    tagColor,
    theme: 'pitch-black',
    gridStyle: 'dots',
    camera: { x: 0, y: 0, zoom: 1 },
    elements: [],
    notes: [],
    createdAt: now,
    updatedAt: now,
  };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BOARDS)) {
        db.createObjectStore(STORE_BOARDS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadWorkspace(): Promise<{ boards: Board[]; activeBoardId: string }> {
  try {
    const db = await openDB();
    const boards = await new Promise<Board[]>((resolve, reject) => {
      const tx = db.transaction(STORE_BOARDS, 'readonly');
      const store = tx.objectStore(STORE_BOARDS);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as Board[]) || []);
      req.onerror = () => reject(req.error);
    });

    const activeMeta = await new Promise<{ key: string; value: string } | undefined>((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const store = tx.objectStore(STORE_META);
      const req = store.get('activeBoardId');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    });

    if (boards.length > 0) {
      boards.sort((a, b) => b.updatedAt - a.updatedAt);
      const validActive = boards.some((b) => b.id === activeMeta?.value)
        ? (activeMeta!.value as string)
        : boards[0].id;
      return { boards, activeBoardId: validActive };
    }
  } catch {
    // Fallback to localStorage
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WorkspaceExport;
        if (parsed.boards?.length) {
          return {
            boards: parsed.boards,
            activeBoardId: parsed.activeBoardId || parsed.boards[0].id,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  const starter = createStarterBoard();
  await saveBoard(starter);
  await saveActiveBoardId(starter.id);
  return { boards: [starter], activeBoardId: starter.id };
}

export async function saveBoard(board: Board): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BOARDS, 'readwrite');
      tx.objectStore(STORE_BOARDS).put(board);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback handled by saveWorkspaceFallback
  }
}

export async function deleteBoardFromStorage(boardId: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BOARDS, 'readwrite');
      tx.objectStore(STORE_BOARDS).delete(boardId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveActiveBoardId(boardId: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: 'activeBoardId', value: boardId });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function saveWorkspaceFallback(boards: Board[], activeBoardId: string): void {
  try {
    const payload: WorkspaceExport = {
      version: 1,
      exportedAt: Date.now(),
      activeBoardId,
      boards,
    };
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
  } catch {
    // quota exceeded or unavailable
  }
}

export function exportWorkspaceJSON(boards: Board[], activeBoardId: string): void {
  const payload: WorkspaceExport = {
    version: 1,
    exportedAt: Date.now(),
    activeBoardId,
    boards,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ObsidianBoard-Workspace-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
