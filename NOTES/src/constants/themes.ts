import type { NoteThemeId, ThemeId } from '../types/board';

export interface BoardThemeConfig {
  id: ThemeId;
  name: string;
  bg: string;
  surface: string;
  gridDot: string;
  gridLine: string;
  gridLineMajor: string;
  ruledLine: string;
  isLight: boolean;
  defaultStrokeColor: string;
}

export const BOARD_THEMES: Record<ThemeId, BoardThemeConfig> = {
  'pitch-black': {
    id: 'pitch-black',
    name: 'Pitch Black',
    bg: '#000000',
    surface: '#09090B',
    gridDot: 'rgba(255, 255, 255, 0.16)',
    gridLine: 'rgba(255, 255, 255, 0.055)',
    gridLineMajor: 'rgba(255, 255, 255, 0.11)',
    ruledLine: 'rgba(255, 255, 255, 0.08)',
    isLight: false,
    defaultStrokeColor: '#FFFFFF',
  },
  chalkboard: {
    id: 'chalkboard',
    name: 'Chalkboard',
    bg: '#0F241D',
    surface: '#0B1B15',
    gridDot: 'rgba(220, 252, 231, 0.18)',
    gridLine: 'rgba(220, 252, 231, 0.06)',
    gridLineMajor: 'rgba(220, 252, 231, 0.12)',
    ruledLine: 'rgba(220, 252, 231, 0.09)',
    isLight: false,
    defaultStrokeColor: '#F0FDF4',
  },
  'deep-slate': {
    id: 'deep-slate',
    name: 'Deep Slate',
    bg: '#12141D',
    surface: '#0D0F16',
    gridDot: 'rgba(148, 163, 184, 0.22)',
    gridLine: 'rgba(148, 163, 184, 0.07)',
    gridLineMajor: 'rgba(148, 163, 184, 0.14)',
    ruledLine: 'rgba(148, 163, 184, 0.1)',
    isLight: false,
    defaultStrokeColor: '#F8FAFC',
  },
  light: {
    id: 'light',
    name: 'Clean Light',
    bg: '#FAFAFA',
    surface: '#FFFFFF',
    gridDot: 'rgba(15, 23, 42, 0.18)',
    gridLine: 'rgba(15, 23, 42, 0.06)',
    gridLineMajor: 'rgba(15, 23, 42, 0.12)',
    ruledLine: 'rgba(59, 130, 246, 0.14)',
    isLight: true,
    defaultStrokeColor: '#18181B',
  },
};

export interface NoteThemeConfig {
  id: NoteThemeId;
  label: string;
  role: string;
  accent: string;
  glow: string;
  darkBg: string;
  lightBg: string;
  headerBgDark: string;
  headerBgLight: string;
}

export const NOTE_THEMES: Record<NoteThemeId, NoteThemeConfig> = {
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    role: 'Main Concepts & Definitions',
    accent: '#00F0FF',
    glow: 'rgba(0, 240, 255, 0.28)',
    darkBg: 'rgba(6, 20, 26, 0.88)',
    lightBg: 'rgba(236, 254, 255, 0.96)',
    headerBgDark: 'rgba(0, 240, 255, 0.12)',
    headerBgLight: 'rgba(0, 240, 255, 0.16)',
  },
  amber: {
    id: 'amber',
    label: 'Amber Gold',
    role: 'Key Formulas & Must-Remember',
    accent: '#FFB800',
    glow: 'rgba(255, 184, 0, 0.28)',
    darkBg: 'rgba(26, 19, 6, 0.88)',
    lightBg: 'rgba(255, 251, 235, 0.96)',
    headerBgDark: 'rgba(255, 184, 0, 0.12)',
    headerBgLight: 'rgba(255, 184, 0, 0.18)',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald Green',
    role: 'Examples, Solutions & Actions',
    accent: '#00E676',
    glow: 'rgba(0, 230, 118, 0.28)',
    darkBg: 'rgba(6, 24, 15, 0.88)',
    lightBg: 'rgba(236, 253, 245, 0.96)',
    headerBgDark: 'rgba(0, 230, 118, 0.12)',
    headerBgLight: 'rgba(0, 230, 118, 0.16)',
  },
  coral: {
    id: 'coral',
    label: 'Coral Pink',
    role: 'Questions, Warnings & Mistakes',
    accent: '#FF4D8D',
    glow: 'rgba(255, 77, 141, 0.28)',
    darkBg: 'rgba(28, 8, 17, 0.88)',
    lightBg: 'rgba(255, 241, 242, 0.96)',
    headerBgDark: 'rgba(255, 77, 141, 0.12)',
    headerBgLight: 'rgba(255, 77, 141, 0.16)',
  },
  violet: {
    id: 'violet',
    label: 'Electric Violet',
    role: 'Summaries & Deep-Dive Notes',
    accent: '#B388FF',
    glow: 'rgba(179, 136, 255, 0.28)',
    darkBg: 'rgba(18, 11, 30, 0.88)',
    lightBg: 'rgba(245, 243, 255, 0.96)',
    headerBgDark: 'rgba(179, 136, 255, 0.12)',
    headerBgLight: 'rgba(179, 136, 255, 0.16)',
  },
};

export const BLACKBOARD_PALETTE = [
  '#FFFFFF',
  '#00F0FF',
  '#FFB800',
  '#00E676',
  '#FF4D8D',
  '#B388FF',
  '#FF6B35',
  '#38BDF8',
  '#FDE047',
  '#A3E635',
  '#F472B6',
  '#18181B',
];

export const TEXT_HIGHLIGHT_COLORS = [
  { name: 'Neon Yellow', color: 'rgba(253, 224, 71, 0.42)', text: '#FEF08A' },
  { name: 'Cyan', color: 'rgba(0, 240, 255, 0.32)', text: '#67E8F9' },
  { name: 'Pink', color: 'rgba(255, 77, 141, 0.35)', text: '#F9A8D4' },
  { name: 'Green', color: 'rgba(0, 230, 118, 0.32)', text: '#6EE7B7' },
];

export const BOARD_TAG_COLORS = [
  '#00F0FF',
  '#FFB800',
  '#00E676',
  '#FF4D8D',
  '#B388FF',
  '#38BDF8',
];
