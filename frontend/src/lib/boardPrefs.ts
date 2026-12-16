import { useSyncExternalStore } from 'react';
import { applyBoardTheme, BOARD_THEMES, DEFAULT_BOARD_THEME } from './boardThemes';

/** How pieces are moved: drag & drop, click-click (with move dots), or both . */
export type MoveMode = 'drag' | 'click' | 'both';

/** Premoves: none, one queued move (a new one replaces it), or a chain. */
export type PremoveMode = 'off' | 'single' | 'multiple';

export interface BoardPrefs {
  moveMode: MoveMode;
  sound: boolean;
  premoveMode: PremoveMode;
  /** premoveMode !== 'off' (kept for older callers). */
  premove: boolean;
  /** Board colors, see boardThemes.ts. */
  boardTheme: string;
}

const KEY = 'board-prefs';
const DEFAULTS: BoardPrefs = { moveMode: 'both', sound: true, premoveMode: 'multiple', premove: true, boardTheme: DEFAULT_BOARD_THEME };
const listeners = new Set<() => void>();

function read(): BoardPrefs {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<BoardPrefs>;
    return {
      moveMode: parsed.moveMode === 'drag' || parsed.moveMode === 'click' ? parsed.moveMode : 'both',
      sound: parsed.sound !== false,
      boardTheme: BOARD_THEMES.some((t) => t.id === parsed.boardTheme) ? parsed.boardTheme! : DEFAULT_BOARD_THEME,
      ...premoveFields(parsed.premoveMode === 'off' || parsed.premoveMode === 'single' || parsed.premoveMode === 'multiple'
        ? parsed.premoveMode
        : parsed.premove === false ? 'off' : 'multiple'),
    };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
applyBoardTheme(current.boardTheme);

export function getBoardPrefs(): BoardPrefs {
  return current;
}

// A function declaration (hoisted): read() runs at module load, above this line.
function premoveFields(premoveMode: PremoveMode) {
  return { premoveMode, premove: premoveMode !== 'off' };
}

export function setBoardPrefs(patch: Partial<BoardPrefs>) {
  current = { ...current, ...patch, ...(patch.premoveMode ? premoveFields(patch.premoveMode) : {}) };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage blocked */ }
  if (patch.boardTheme) applyBoardTheme(current.boardTheme);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    current = read();
    applyBoardTheme(current.boardTheme);
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useBoardPrefs(): BoardPrefs {
  return useSyncExternalStore(subscribe, getBoardPrefs, getBoardPrefs);
}

export const canDragWith = (mode: MoveMode) => mode !== 'click';
export const canClickWith = (mode: MoveMode) => mode !== 'drag';

/** Clears every remembered board size (ResizableBoard stores them per page). */
export function resetBoardSizes() {
  try {
    Object.keys(localStorage).filter((key) => key.startsWith('board-size:')).forEach((key) => localStorage.removeItem(key));
  } catch { /* ignore */ }
}

/** How many premoves can be queued with these settings. */
export const premoveLimit = (prefs: BoardPrefs, max: number) => (prefs.premoveMode === 'single' ? 1 : prefs.premoveMode === 'off' ? 0 : max);
