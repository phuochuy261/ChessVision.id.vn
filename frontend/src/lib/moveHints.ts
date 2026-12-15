import type { CSSProperties } from 'react';
import type { Square } from 'chess.js';

export const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(127, 166, 80, 0.55)' };
export const PREMOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(214, 72, 64, 0.55)' };

const dot: CSSProperties = { backgroundImage: 'radial-gradient(circle, rgba(0,0,0,.24) 22%, transparent 24%)' };
const ring: CSSProperties = { backgroundImage: 'radial-gradient(circle, transparent 58%, rgba(0,0,0,.28) 60%)' };

/** Chess.com-style hints for the selected piece: dots on empty squares, rings on captures. */
/** Anything that lists legal moves like chess.js (chess.js itself, or the Chess960 layer). */
export interface MoveSource { moves(options: { square: Square; verbose: true }): Array<{ to: string; captured?: string }> }

export function addMoveHints(styles: Record<string, CSSProperties>, chess: MoveSource, from: string | null) {
  if (!from) return styles;
  styles[from] = { ...styles[from], ...SELECTED_STYLE };
  let moves: Array<{ to: string; captured?: string }> = [];
  try { moves = chess.moves({ square: from as Square, verbose: true }); } catch { moves = []; }
  for (const move of moves) styles[move.to] = { ...styles[move.to], ...(move.captured ? ring : dot) };
  return styles;
}
