import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

/**
 * Chess960 (Fischer Random) on top of chess.js, which does not know 960
 * castling. chess.js always holds the position *without* castling rights;
 * this class tracks the rights itself (as rook squares), generates and plays
 * castling moves, and keeps its own move list / repetition count because a
 * castling move reloads the chess.js position.
 *
 * Castling is entered like on Lichess: move the king onto its own rook, or
 * onto its final square (g/c file) when that is not also a normal king move.
 * Afterwards the king is on g1/c1 (g8/c8) and the rook on f1/d1 (f8/d8).
 *
 * NOTE: this file is duplicated in frontend/src/lib/chess960.ts — keep both in sync.
 */

export interface CastlingMove {
  color: Color;
  side: "k" | "q";
  kingFrom: Square;
  rookFrom: Square;
  kingTo: Square;
  rookTo: Square;
}

export interface SimpleMove {
  from: string;
  to: string;
  san: string;
  promotion?: string;
  captured?: string;
  flags: string;
  castling?: CastlingMove;
}

const FILES = "abcdefgh";
const sq = (file: number, rank: number) => `${FILES[file]}${rank}` as Square;
const fileOf = (s: string) => FILES.indexOf(s[0]);

/** A random Chess960 back rank, e.g. "RNBKQBNR" (bishops on opposite colors, king between the rooks). */
export function randomBackRank(random = Math.random): string {
  const rank: (string | null)[] = Array(8).fill(null);
  const pick = (cands: number[]) => cands[Math.floor(random() * cands.length)];
  rank[pick([0, 2, 4, 6])] = "B";
  rank[pick([1, 3, 5, 7])] = "B";
  const free = () => rank.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  rank[pick(free())] = "Q";
  rank[pick(free())] = "N";
  rank[pick(free())] = "N";
  const [r1, k, r2] = free();
  rank[r1] = "R"; rank[k] = "K"; rank[r2] = "R";
  return rank.join("");
}

export function chess960StartFen(backRank = randomBackRank()): string {
  return `${backRank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${backRank} w - - 0 1`;
}

/** Castling rights of a fresh 960 start position: both rooks of both sides. */
export function initialRights(fen: string): string[] {
  const rows = fen.split(" ")[0].split("/");
  const rights: string[] = [];
  const scan = (row: string, rank: number, rook: string) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      if (ch === rook) rights.push(sq(f, rank));
      f++;
    }
  };
  scan(rows[7], 1, "R");
  scan(rows[0], 8, "r");
  return rights;
}

export class Chess960Game {
  private c: Chess;
  /** Rook squares that may still castle, e.g. ["b1", "g1", "b8", "g8"]. */
  rights: string[];
  private sans: string[] = [];
  private seen = new Map<string, number>();
  readonly startFen: string;
  private headers: Record<string, string> = {};
  private resultTag = "*";

  constructor(fen: string = chess960StartFen(), rights?: string[]) {
    const plain = fen.split(" ");
    plain[2] = "-";
    this.c = new Chess(plain.join(" "));
    this.startFen = this.c.fen();
    this.rights = rights ? [...rights] : initialRights(fen);
    this.record();
  }

  /* ---- read-only API (mirrors chess.js) ---- */
  fen() { return this.c.fen(); }
  turn() { return this.c.turn(); }
  inCheck() { return this.c.inCheck(); }
  board() { return this.c.board(); }
  get(square: Square) { return this.c.get(square); }
  history() { return [...this.sans]; }
  isCheckmate() { return this.c.isCheckmate(); }
  isStalemate() { return this.c.isStalemate() && this.castlingMoves().length === 0; }
  isInsufficientMaterial() { return this.c.isInsufficientMaterial(); }
  isDrawByFiftyMoves() { return this.c.isDrawByFiftyMoves(); }
  isThreefoldRepetition() { return (this.seen.get(this.key()) ?? 0) >= 3; }
  isGameOver() { return this.isCheckmate() || this.isStalemate() || this.isInsufficientMaterial() || this.isDrawByFiftyMoves() || this.isThreefoldRepetition(); }

  private key() {
    const [placement, turn, , ep] = this.c.fen().split(" ");
    return `${placement} ${turn} ${[...this.rights].sort().join("")} ${ep}`;
  }
  private record() { const k = this.key(); this.seen.set(k, (this.seen.get(k) ?? 0) + 1); }

  /** Legal castling moves for the side to move. */
  castlingMoves(): CastlingMove[] {
    const color = this.c.turn();
    if (this.c.inCheck()) return [];
    const rank = color === "w" ? 1 : 8;
    const kingSquare = this.c.board().flat().find((p) => p && p.type === "k" && p.color === color)?.square;
    if (!kingSquare || Number(kingSquare[1]) !== rank) return [];
    const kingFile = fileOf(kingSquare);
    const enemy: Color = color === "w" ? "b" : "w";
    const out: CastlingMove[] = [];
    for (const rookSquare of this.rights) {
      if (Number(rookSquare[1]) !== rank) continue;
      const rook = this.c.get(rookSquare as Square);
      if (!rook || rook.type !== "r" || rook.color !== color) continue;
      const rookFile = fileOf(rookSquare);
      const side: "k" | "q" = rookFile > kingFile ? "k" : "q";
      const kingTo = sq(side === "k" ? 6 : 2, rank);
      const rookTo = sq(side === "k" ? 5 : 3, rank);
      const lo = Math.min(kingFile, rookFile, fileOf(kingTo), fileOf(rookTo));
      const hi = Math.max(kingFile, rookFile, fileOf(kingTo), fileOf(rookTo));
      let blocked = false;
      for (let f = lo; f <= hi && !blocked; f++) {
        const s = sq(f, rank);
        if (s === kingSquare || s === rookSquare) continue;
        if (this.c.get(s)) blocked = true;
      }
      if (blocked) continue;
      // The king may not pass through or land on an attacked square (checked without king and rook on the board).
      const probe = new Chess(this.c.fen());
      probe.remove(kingSquare);
      probe.remove(rookSquare as Square);
      const step = Math.sign(fileOf(kingTo) - kingFile);
      let safe = true;
      for (let f = kingFile; ; f += step) {
        if (probe.isAttacked(sq(f, rank), enemy)) { safe = false; break; }
        if (f === fileOf(kingTo) || step === 0) break;
      }
      if (safe) out.push({ color, side, kingFrom: kingSquare, rookFrom: rookSquare as Square, kingTo, rookTo });
    }
    return out;
  }

  /** Like chess.js moves({ square, verbose: true }); castling appears with `to` = rook square and = king target. */
  moves(options: { square?: string; verbose: true }): SimpleMove[] {
    const normal = (options.square ? this.c.moves({ square: options.square as Square, verbose: true }) : this.c.moves({ verbose: true }))
      .map((m) => ({ from: m.from, to: m.to, san: m.san, promotion: m.promotion, captured: m.captured, flags: m.flags }));
    const castles = this.castlingMoves().filter((m) => !options.square || m.kingFrom === options.square);
    const extra: SimpleMove[] = [];
    for (const m of castles) {
      const san = m.side === "k" ? "O-O" : "O-O-O";
      extra.push({ from: m.kingFrom, to: m.rookFrom, san, flags: m.side, castling: m });
      if (m.kingTo !== m.kingFrom && m.kingTo !== m.rookFrom && !normal.some((n) => n.from === m.kingFrom && n.to === m.kingTo)) {
        extra.push({ from: m.kingFrom, to: m.kingTo, san, flags: m.side, castling: m });
      }
    }
    return [...normal, ...extra];
  }

  private resolveCastling(from: string, to: string): CastlingMove | null {
    for (const m of this.castlingMoves()) {
      if (m.kingFrom !== from) continue;
      if (to === m.rookFrom) return m;
      if (to === m.kingTo && to !== from) {
        const normal = this.c.moves({ square: from as Square, verbose: true }).some((n) => n.to === to);
        if (!normal) return m;
      }
    }
    return null;
  }

  /** Plays a move; returns null when illegal (never throws). */
  move(input: { from: string; to: string; promotion?: string }): SimpleMove | null {
    const castle = this.resolveCastling(input.from, input.to);
    if (castle) return this.castle(castle);
    const moverRights = this.rights;
    let m: Move;
    try {
      m = this.c.move({ from: input.from as Square, to: input.to as Square, promotion: input.promotion as PieceSymbol | undefined });
    } catch {
      return null;
    }
    if (!m) return null;
    if (m.piece === "k") this.rights = moverRights.filter((r) => Number(r[1]) !== (m.color === "w" ? 1 : 8));
    this.rights = this.rights.filter((r) => r !== m.from && r !== m.to);
    this.sans.push(m.san);
    this.record();
    return { from: m.from, to: m.to, san: m.san, promotion: m.promotion, captured: m.captured, flags: m.flags };
  }

  private castle(m: CastlingMove): SimpleMove {
    const probe = new Chess(this.c.fen());
    probe.remove(m.kingFrom);
    probe.remove(m.rookFrom);
    probe.put({ type: "k", color: m.color }, m.kingTo);
    probe.put({ type: "r", color: m.color }, m.rookTo);
    const [, , , , half, full] = this.c.fen().split(" ");
    const placement = probe.fen().split(" ")[0];
    const next = `${placement} ${m.color === "w" ? "b" : "w"} - - ${Number(half) + 1} ${Number(full) + (m.color === "b" ? 1 : 0)}`;
    this.c.load(next);
    this.rights = this.rights.filter((r) => Number(r[1]) !== (m.color === "w" ? 1 : 8));
    const san = (m.side === "k" ? "O-O" : "O-O-O") + (this.c.isCheckmate() ? "#" : this.c.inCheck() ? "+" : "");
    this.sans.push(san);
    this.record();
    return { from: m.kingFrom, to: m.rookFrom, san, flags: m.side, castling: m };
  }

  /* ---- PGN ---- */
  setHeader(key: string, value: string) {
    if (key === "Result") this.resultTag = value;
    this.headers[key] = value;
    return this.headers;
  }

  pgn(): string {
    const headers: Record<string, string> = { ...this.headers, Variant: "Chess960", SetUp: "1", FEN: this.startFen };
    const lines = Object.entries(headers).map(([k, v]) => `[${k} "${v.replace(/"/g, "'")}"]`);
    const startBlack = this.startFen.split(" ")[1] === "b";
    let moveNumber = Number(this.startFen.split(" ")[5]) || 1;
    const parts: string[] = [];
    this.sans.forEach((san, i) => {
      const whiteToMove = (i % 2 === 0) !== startBlack;
      if (whiteToMove) parts.push(`${moveNumber}. ${san}`);
      else { if (i === 0) parts.push(`${moveNumber}... ${san}`); else parts.push(san); moveNumber++; }
    });
    return `${lines.join("\n")}\n\n${parts.join(" ")} ${this.resultTag}`.trim();
  }
}
