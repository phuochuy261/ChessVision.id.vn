import type { CSSProperties } from 'react';
import { Chess, type Square } from 'chess.js';

export const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(127, 166, 80, 0.55)' };
export const PREMOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(214, 72, 64, 0.55)' };

const dot: CSSProperties = { background: 'radial-gradient(circle, rgba(0,0,0,.24) 22%, transparent 24%)' };
const ring: CSSProperties = { background: 'radial-gradient(circle, transparent 58%, rgba(0,0,0,.28) 60%)' };

/** Chess.com-style hints for the selected piece: dots on empty squares, rings on captures. */
export function addMoveHints(styles: Record<string, CSSProperties>, chess: Chess, from: string | null) {
  if (!from) return styles;
  styles[from] = { ...styles[from], ...SELECTED_STYLE };
  let moves: Array<{ to: string; captured?: string }> = [];
  try { moves = chess.moves({ square: from as Square, verbose: true }); } catch { moves = []; }
  for (const move of moves) styles[move.to] = { ...styles[move.to], ...(move.captured ? ring : dot) };
  return styles;
}

/** Squares the piece on `from` may be premoved to while it is the opponent's turn. */
export function premoveTargets(fen: string, from: string, color: 'w' | 'b'): string[] {
  const parts = fen.split(' ');
  parts[1] = color;
  parts[3] = '-';
  const targets = new Set<string>();
  try {
    const chess = new Chess(parts.join(' '), { skipValidation: true });
    const piece = chess.get(from as Square);
    if (!piece || piece.color !== color) return [];
    for (const move of chess.moves({ square: from as Square, verbose: true })) targets.add(move.to);
    if (piece.type === 'p') {
      // The opponent may still put a piece on a diagonal square: allow the capture.
      const file = from.charCodeAt(0);
      const rank = Number(from[1]) + (color === 'w' ? 1 : -1);
      for (const df of [-1, 1]) {
        const f = file + df;
        if (f >= 97 && f <= 104 && rank >= 1 && rank <= 8) {
          const square = `${String.fromCharCode(f)}${rank}`;
          if (chess.get(square as Square)?.color !== color) targets.add(square);
        }
      }
    }
  } catch {
    return [];
  }
  return [...targets];
}

export function addPremoveHints(styles: Record<string, CSSProperties>, fen: string, from: string | null, color: 'w' | 'b') {
  if (!from) return styles;
  styles[from] = { ...styles[from], ...SELECTED_STYLE };
  for (const square of premoveTargets(fen, from, color)) styles[square] = { ...styles[square], ...dot };
  return styles;
}
