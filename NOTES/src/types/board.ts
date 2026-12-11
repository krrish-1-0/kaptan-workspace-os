export type ThemeId = 'pitch-black' | 'chalkboard' | 'deep-slate' | 'light';
export type GridStyle = 'solid' | 'dots' | 'graph' | 'ruled';

export type ToolId =
  | 'select'
  | 'text'
  | 'pen'
  | 'highlighter'
  | 'shape'
  | 'eraser'
  | 'hand'
  | 'laser';

export type BrushType = 'gel' | 'chalk' | 'highlighter';

export type ShapeType =
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'curved-arrow'
  | 'sticky';

export type EraserMode = 'stroke' | 'precision';

export type NoteThemeId = 'cyan' | 'amber' | 'emerald' | 'coral' | 'violet';

export interface StrokePoint {
  x: number;
  y: number;
  pressure?: number;
  t?: number;
}

export interface DrawingElement {
  id: string;
  kind: 'stroke' | 'shape';
  brushType?: BrushType;
  shapeType?: ShapeType;
  points: StrokePoint[];
  // Bounding box in world coordinates (used for shapes & fast hit testing)
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  size: number;
  opacity: number;
  zIndex: number;
  createdAt: number;
}

export interface NoteCard {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  theme: NoteThemeId;
  title: string;
  contentHtml: string;
  zIndex: number;
  createdAt: number;
  updatedAt: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Board {
  id: string;
  name: string;
  tagColor: string;
  theme: ThemeId;
  gridStyle: GridStyle;
  camera: Camera;
  elements: DrawingElement[];
  notes: NoteCard[];
  createdAt: number;
  updatedAt: number;
}

export interface HistorySnapshot {
  elements: DrawingElement[];
  notes: NoteCard[];
}

export interface LaserTrailPoint {
  x: number;
  y: number;
  createdAt: number;
}

export interface SelectionState {
  elementIds: string[];
  noteIds: string[];
}
