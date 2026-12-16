import { defaultPieces } from 'react-chessboard';

export interface PuzzleSummary {
  id: string; fen: string; title: string; description: string | null; mateIn: number | null; rating: number | null;
  authorName: string; status: 'pending' | 'approved' | 'rejected'; source: string; attempts: number; solves: number; createdAt: string;
  solution?: string | null;
}

const SOLVED_KEY = 'solvedPuzzles';
export const loadSolved = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(SOLVED_KEY) || '[]')); } catch { return new Set(); }
};
export const markSolved = (id: string) => {
  const set = loadSolved(); set.add(id);
  localStorage.setItem(SOLVED_KEY, JSON.stringify([...set]));
};

/** 8×8 grid (rank 8 first) of piece codes like "wK", or "" for empty. */
export function placementToGrid(placement: string): string[][] {
  return placement.split('/').slice(0, 8).map((rank) => {
    const row: string[] = [];
    for (const ch of rank) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) row.push('');
      else row.push((ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase());
    }
    while (row.length < 8) row.push('');
    return row.slice(0, 8);
  });
}

export function gridToPlacement(grid: string[][]): string {
  return grid.map((row) => {
    let out = '', empty = 0;
    for (const cell of row) {
      if (!cell) { empty++; continue; }
      if (empty) { out += empty; empty = 0; }
      out += cell[0] === 'w' ? cell[1] : cell[1].toLowerCase();
    }
    return out + (empty ? empty : '');
  }).join('/');
}

export const squareToIndex = (square: string) => ({ row: 8 - Number(square[1]), col: square.charCodeAt(0) - 97 });

export function PieceIcon({ code, className = '' }: { code: string; className?: string }) {
  const Piece = defaultPieces[code as keyof typeof defaultPieces];
  return Piece ? <span className={className}><Piece svgStyle={{ width: '100%', height: '100%' }} /></span> : null;
}

/** Light static board for lists (no drag-and-drop machinery). */
export function MiniBoard({ fen, flipped = false }: { fen: string; flipped?: boolean }) {
  const grid = placementToGrid(fen.split(' ')[0]);
  const rows = flipped ? [...grid].reverse().map((r) => [...r].reverse()) : grid;
  return (
    <div className="grid aspect-square w-full grid-cols-8 overflow-hidden rounded-md">
      {rows.flatMap((row, r) => row.map((cell, c) => (
        <div key={`${r}-${c}`} className="relative" style={{ backgroundColor: (r + c) % 2 ? 'var(--board-dark)' : 'var(--board-light)' }}>
          {cell && <PieceIcon code={cell} className="absolute inset-0" />}
        </div>
      )))}
    </div>
  );
}
