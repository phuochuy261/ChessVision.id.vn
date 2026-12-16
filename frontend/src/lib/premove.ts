import { Chess, type Square } from 'chess.js';

/**
 * Premoves like popular chess sites:
 * - While it is the opponent's turn you can queue several moves.
 * - A premove only has to follow the piece's movement pattern (ignoring other
 *   pieces), so you can premove onto your own piece's square ("recapture"),
 *   through pieces, or a king capture that may turn out to be illegal.
 * - When your turn comes, the first queued move is checked against the real
 *   position: legal → it is played, otherwise the whole queue is cancelled.
 */

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export interface BoardPiece { color: Color; type: PieceType }
export type VirtualBoard = Record<string, BoardPiece>;
export interface Premove { from: string; to: string }

export const MAX_PREMOVES = 10;
const FILES = 'abcdefgh';

export function boardFromFen(fen: string): VirtualBoard {
  const board: VirtualBoard = {};
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
      board[`${FILES[file]}${8 - r}`] = { color, type: ch.toLowerCase() as PieceType };
      file += 1;
    }
  });
  return board;
}

/** The position as it will look after the queued premoves (used for display and further premoves). */
export function applyPremoves(board: VirtualBoard, queue: Premove[]): VirtualBoard {
  const next = { ...board };
  for (const { from, to } of queue) {
    const piece = next[from];
    if (!piece) continue;
    delete next[from];
    const lastRank = piece.color === 'w' ? '8' : '1';
    next[to] = piece.type === 'p' && to[1] === lastRank ? { color: piece.color, type: 'q' } : piece;
    // Castling premove: bring the rook along.
    if (piece.type === 'k' && from[0] === 'e' && (to[0] === 'g' || to[0] === 'c') && from[1] === to[1]) {
      const rank = from[1];
      const [rookFrom, rookTo] = to[0] === 'g' ? [`h${rank}`, `f${rank}`] : [`a${rank}`, `d${rank}`];
      const rook = next[rookFrom];
      if (rook?.type === 'r' && rook.color === piece.color) { delete next[rookFrom]; next[rookTo] = rook; }
    }
  }
  return next;
}

export function toPositionObject(board: VirtualBoard): Record<string, { pieceType: string }> {
  const position: Record<string, { pieceType: string }> = {};
  for (const [square, piece] of Object.entries(board)) position[square] = { pieceType: `${piece.color}${piece.type.toUpperCase()}` };
  return position;
}

const inside = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
const name = (f: number, r: number) => `${FILES[f]}${r + 1}`;

/** Squares the piece on `from` may premove to: its movement pattern on an empty board. */
export function premoveDestinations(board: VirtualBoard, from: string): string[] {
  const piece = board[from];
  if (!piece) return [];
  const f = FILES.indexOf(from[0]);
  const r = Number(from[1]) - 1;
  const out: string[] = [];
  const add = (df: number, dr: number) => { if (inside(f + df, r + dr)) out.push(name(f + df, r + dr)); };
  const slide = (dirs: number[][]) => {
    for (const [df, dr] of dirs) for (let i = 1; i < 8; i += 1) { if (!inside(f + df * i, r + dr * i)) break; out.push(name(f + df * i, r + dr * i)); }
  };
  const diagonal = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const straight = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  switch (piece.type) {
    case 'p': {
      const dir = piece.color === 'w' ? 1 : -1;
      add(0, dir);
      if (r === (piece.color === 'w' ? 1 : 6)) add(0, 2 * dir);
      add(-1, dir); add(1, dir);
      break;
    }
    case 'n': for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) add(df, dr); break;
    case 'b': slide(diagonal); break;
    case 'r': slide(straight); break;
    case 'q': slide([...diagonal, ...straight]); break;
    case 'k': {
      for (const [df, dr] of [...diagonal, ...straight]) add(df, dr);
      const homeRank = piece.color === 'w' ? 0 : 7;
      if (f === 4 && r === homeRank) { add(2, 0); add(-2, 0); }
      break;
    }
  }
  return out;
}

/** The legal move for a premove in the real position, or null (then the queue is cancelled). */
export function resolvePremove(fen: string, premove: Premove): { from: string; to: string; promotion?: 'q' } | null {
  try {
    const chess = new Chess(fen);
    const move = chess.moves({ square: premove.from as Square, verbose: true }).find((m) => m.to === premove.to);
    if (!move) return null;
    return { from: move.from, to: move.to, ...(move.promotion ? { promotion: 'q' as const } : {}) };
  } catch {
    return null;
  }
}

/**
 * Queue a premove. `limit` comes from the premove setting: 0 = off,
 * 1 = single (a new premove replaces the queued one), more = a chain.
 * Returns the new queue, or null when the premove is not allowed.
 */
export function addPremove(queue: Premove[], real: VirtualBoard, from: string, to: string, color: Color, limit: number): Premove[] | null {
  if (limit <= 0 || from === to) return null;
  const replace = limit === 1 && queue.length >= 1;
  if (!replace && queue.length >= limit) return null;
  const base = replace ? [] : queue;
  const board = applyPremoves(real, base);
  if (board[from]?.color !== color || !premoveDestinations(board, from).includes(to)) return null;
  return [...base, { from, to }];
}

/** Tapping a square that a premove starts from or lands on cancels the queue. */
export const touchesPremove = (queue: Premove[], square: string) => queue.some((p) => p.from === square || p.to === square);
