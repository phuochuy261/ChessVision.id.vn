import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { Chess, type Square } from 'chess.js';
import { playSound } from './sound';

/**
 * "You left your king in check" (like Chess.com): a move the piece could make by
 * its own rules, but which is illegal because the king would be (or stay) attacked.
 * Returns the king's square to flash, or null for a legal move / a move the piece
 * cannot make at all (a random click should not set off the alarm).
 */
export function exposedKingSquare(fen: string, from: string, to: string): string | null {
  let chess: Chess;
  try { chess = new Chess(fen); } catch { return null; }
  const piece = chess.get(from as Square);
  if (!piece || piece.color !== chess.turn() || from === to) return null;
  if (chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to)) return null;

  const board = grid(fen);
  const [fc, fr] = xy(from), [tc, tr] = xy(to);
  const target = board[tr][tc];
  if (target && target[0] === piece.color) return null;
  const ep = fen.split(' ')[3];
  if (!reachable(board, piece.type, piece.color, fc, fr, tc, tr, ep === to)) return null;

  // Play it on a scratch board and look at our king.
  board[tr][tc] = board[fr][fc];
  board[fr][fc] = '';
  if (piece.type === 'p' && ep === to && !target) board[fr][tc] = '';
  const king = findKing(board, piece.color);
  if (!king) return null;
  return attacked(board, king[0], king[1], piece.color === 'w' ? 'b' : 'w') ? `${'abcdefgh'[king[0]]}${8 - king[1]}` : null;
}

/** Flash state for a board: call `check(fen, from, to)` on a rejected move. */
export function useKingWarning() {
  const [flash, setFlash] = useState<{ square: string; id: number } | null>(null);
  const timer = useRef<number | null>(null);
  const check = useCallback((fen: string, from: string, to: string) => {
    const square = exposedKingSquare(fen, from, to);
    if (!square) return false;
    if (timer.current) window.clearTimeout(timer.current);
    setFlash({ square, id: Date.now() });
    playSound('warning');
    timer.current = window.setTimeout(() => setFlash(null), 1000);
    return true;
  }, []);
  /** Merge into the board's squareStyles. */
  const styles: Record<string, CSSProperties> = flash
    ? { [flash.square]: { animation: `king-warning-${flash.id % 2} 0.32s ease-in-out 3` } }
    : {};
  return { check, styles };
}

/* ----------------------------- board helpers ----------------------------- */

const xy = (square: string): [number, number] => [square.charCodeAt(0) - 97, 8 - Number(square[1])];

/** board[row][col], row 0 = rank 8; cells like "wK" or "". */
function grid(fen: string): string[][] {
  return fen.split(' ')[0].split('/').map((rank) => {
    const row: string[] = [];
    for (const ch of rank) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) row.push('');
      else row.push((ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase());
    }
    return row;
  });
}

const inside = (c: number, r: number) => c >= 0 && c < 8 && r >= 0 && r < 8;
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const KING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

function clearPath(board: string[][], fc: number, fr: number, tc: number, tr: number) {
  const dc = Math.sign(tc - fc), dr = Math.sign(tr - fr);
  for (let c = fc + dc, r = fr + dr; c !== tc || r !== tr; c += dc, r += dr) if (board[r][c]) return false;
  return true;
}

function reachable(board: string[][], type: string, color: string, fc: number, fr: number, tc: number, tr: number, enPassant: boolean) {
  const dc = tc - fc, dr = tr - fr;
  const adc = Math.abs(dc), adr = Math.abs(dr);
  switch (type) {
    case 'n': return (adc === 1 && adr === 2) || (adc === 2 && adr === 1);
    case 'k': return adc <= 1 && adr <= 1;
    case 'r': return (dc === 0 || dr === 0) && clearPath(board, fc, fr, tc, tr);
    case 'b': return adc === adr && clearPath(board, fc, fr, tc, tr);
    case 'q': return (dc === 0 || dr === 0 || adc === adr) && clearPath(board, fc, fr, tc, tr);
    case 'p': {
      const dir = color === 'w' ? -1 : 1;
      const start = color === 'w' ? 6 : 1;
      if (dc === 0 && dr === dir) return !board[tr][tc];
      if (dc === 0 && dr === 2 * dir && fr === start) return !board[fr + dir][fc] && !board[tr][tc];
      if (adc === 1 && dr === dir) return Boolean(board[tr][tc]) || enPassant;
      return false;
    }
  }
  return false;
}

function findKing(board: string[][], color: string): [number, number] | null {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (board[r][c] === `${color}k`) return [c, r];
  return null;
}

function attacked(board: string[][], c: number, r: number, by: string) {
  const at = (cc: number, rr: number) => (inside(cc, rr) ? board[rr][cc] : '');
  if (KNIGHT.some(([dc, dr]) => at(c + dc, r + dr) === `${by}n`)) return true;
  if (KING.some(([dc, dr]) => at(c + dc, r + dr) === `${by}k`)) return true;
  const pawnRow = by === 'w' ? r + 1 : r - 1; // white pawns attack upwards (towards row 0)
  if (at(c - 1, pawnRow) === `${by}p` || at(c + 1, pawnRow) === `${by}p`) return true;
  const ray = (dirs: number[][], kinds: string[]) => dirs.some(([dc, dr]) => {
    for (let cc = c + dc, rr = r + dr; inside(cc, rr); cc += dc, rr += dr) {
      const cell = board[rr][cc];
      if (!cell) continue;
      return cell[0] === by && kinds.includes(cell[1]);
    }
    return false;
  });
  return ray(ROOK, ['r', 'q']) || ray(BISHOP, ['b', 'q']);
}
