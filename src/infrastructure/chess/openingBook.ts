import { Chess } from "chess.js";
import { BOOK_POSITIONS } from "./bookPositions";

export interface OpeningLine {
  eco: string;
  name: string;
  moves: string[];
}

const cleanSan = (san: string): string => san.replace(/[!?]+/g, "");

/** A compact deterministic opening book. Longest matching line wins. */
export const OPENING_BOOK: OpeningLine[] = [
  { eco: "C60", name: "Ruy Lopez", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5"] },
  { eco: "C65", name: "Ruy Lopez, Berlin Defense", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6"] },
  { eco: "C50", name: "Italian Game", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4"] },
  { eco: "C55", name: "Italian Game, Two Knights Defense", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6"] },
  { eco: "C44", name: "Scotch Game", moves: ["e4", "e5", "Nf3", "Nc6", "d4"] },
  { eco: "C42", name: "Petrov's Defense", moves: ["e4", "e5", "Nf3", "Nf6"] },
  { eco: "C20", name: "King's Gambit", moves: ["e4", "e5", "f4"] },
  { eco: "B20", name: "Sicilian Defense", moves: ["e4", "c5"] },
  { eco: "B90", name: "Sicilian Defense, Najdorf", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"] },
  { eco: "B70", name: "Sicilian Defense, Dragon", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "g6"] },
  { eco: "B30", name: "Sicilian Defense, Rossolimo", moves: ["e4", "c5", "Nf3", "Nc6", "Bb5"] },
  { eco: "C00", name: "French Defense", moves: ["e4", "e6"] },
  { eco: "C10", name: "French Defense, Rubinstein", moves: ["e4", "e6", "d4", "d5", "Nc3", "dxe4"] },
  { eco: "B10", name: "Caro-Kann Defense", moves: ["e4", "c6"] },
  { eco: "B12", name: "Caro-Kann, Advance Variation", moves: ["e4", "c6", "d4", "d5", "e5"] },
  { eco: "B01", name: "Scandinavian Defense", moves: ["e4", "d5"] },
  { eco: "B07", name: "Pirc Defense", moves: ["e4", "d6", "d4", "Nf6", "Nc3", "g6"] },
  { eco: "B06", name: "Modern Defense", moves: ["e4", "g6"] },
  { eco: "D06", name: "Queen's Gambit", moves: ["d4", "d5", "c4"] },
  { eco: "D30", name: "Queen's Gambit Declined", moves: ["d4", "d5", "c4", "e6"] },
  { eco: "D20", name: "Queen's Gambit Accepted", moves: ["d4", "d5", "c4", "dxc4"] },
  { eco: "D10", name: "Slav Defense", moves: ["d4", "d5", "c4", "c6"] },
  { eco: "E60", name: "King's Indian Defense", moves: ["d4", "Nf6", "c4", "g6"] },
  { eco: "E20", name: "Nimzo-Indian Defense", moves: ["d4", "Nf6", "c4", "e6", "Nc3", "Bb4"] },
  { eco: "E00", name: "Catalan Opening", moves: ["d4", "Nf6", "c4", "e6", "g3"] },
  { eco: "A57", name: "Benko Gambit", moves: ["d4", "Nf6", "c4", "c5", "d5", "b5"] },
  { eco: "A40", name: "Benoni Defense", moves: ["d4", "Nf6", "c4", "c5", "d5"] },
  { eco: "A45", name: "Trompowsky Attack", moves: ["d4", "Nf6", "Bg5"] },
  { eco: "A10", name: "English Opening", moves: ["c4"] },
  { eco: "A04", name: "Réti Opening", moves: ["Nf3"] },
  { eco: "A00", name: "Bird Opening", moves: ["f4"] },
  { eco: "B00", name: "King's Pawn Opening", moves: ["e4"] },
  { eco: "A40", name: "Queen's Pawn Opening", moves: ["d4"] },
].sort((a, b) => b.moves.length - a.moves.length);

export function findOpening(sanMoves: string[]): OpeningLine | null {
  const normalized = sanMoves.map(cleanSan);
  return OPENING_BOOK.find((line) =>
    line.moves.every((move, index) => normalized[index] === move)
  ) || null;
}

/**
 * A move is "Book" when the position it reaches is a known opening position
 * (see bookPositions.ts, ~300 theory lines), so transpositions count too.
 * Only from the standard start position.
 */
export function isBookMove(sanMoves: string[], ply: number): boolean {
  if (ply < 1 || ply > sanMoves.length || ply > 40) return false;
  const chess = new Chess();
  try {
    for (const san of sanMoves.slice(0, ply)) chess.move(cleanSan(san));
  } catch {
    return false;
  }
  return BOOK_POSITIONS.has(chess.fen().split(" ").slice(0, 3).join(" "));
}
