/**
 * Pure tournament logic (no I/O): pairings for Swiss / round robin / arena and
 * standings with tie-breaks in the style of chess-results.com.
 *
 * Scoring: win 1, draw ½, loss 0. A pairing-allocated bye (odd number of
 * players in Swiss / round robin) is worth 1 point and is not counted as a
 * game for tie-breaks.
 */

export type Format = "swiss" | "round_robin" | "arena";
export type GameResult = "1-0" | "0-1" | "1/2-1/2" | "*";

export interface TPlayer {
  key: number; // seed number (1 = joined first), public identifier
  id: string; // identity id (userId or guest:<uuid>), never sent to clients
  userId: string | null;
  name: string;
  joinedAt: number;
  withdrawn: boolean;
  paused: boolean; // arena: not paired until resumed
}

export interface TGame {
  gameId: string | null; // null for a bye
  round: number; // arena: 0
  white: number; // player key
  black: number | null; // null = bye for white
  result: GameResult;
  status: "playing" | "done";
  termination?: string;
  startedAt: number;
  endedAt?: number;
}

export interface Standing {
  rank: number;
  key: number;
  name: string;
  userId: string | null;
  withdrawn: boolean;
  score: number;
  played: number;
  wins: number;
  tiebreaks: number[];
  /** Per round (Swiss / round robin): e.g. "+5w" = beat #5 with white, "=3b", "-7w", "+ bye" */
  roundResults: string[];
  /** Arena: results of the last games, newest last: 1 / 0.5 / 0 */
  history: number[];
}

export const TIEBREAK_LABELS: Record<Format, string[]> = {
  swiss: ["BH-C1", "BH", "SB", "Thắng"],
  round_robin: ["SB", "Thắng", "ĐK"],
  arena: ["SB", "Thắng", "BH"],
};

export const TIEBREAK_HELP: Record<string, string> = {
  "BH-C1": "Buchholz Cut 1: tổng điểm các đối thủ, bỏ đối thủ thấp điểm nhất",
  BH: "Buchholz: tổng điểm các đối thủ đã gặp",
  SB: "Sonneborn-Berger: tổng điểm đối thủ mình thắng + ½ điểm đối thủ mình hòa",
  Thắng: "Số ván thắng",
  "ĐK": "Đối kháng trực tiếp giữa các kỳ thủ bằng điểm",
};

export const scoreOf = (result: GameResult, asWhite: boolean): number => {
  if (result === "1/2-1/2") return 0.5;
  if (result === "1-0") return asWhite ? 1 : 0;
  if (result === "0-1") return asWhite ? 0 : 1;
  return 0;
};

interface Tally {
  score: number;
  played: number;
  wins: number;
  whites: number;
  blacks: number;
  lastColor: "w" | "b" | null;
  byes: number;
  opponents: { key: number; points: number }[];
  lastOpponent: number | null;
}

export function tallies(players: TPlayer[], games: TGame[]): Map<number, Tally> {
  const map = new Map<number, Tally>();
  for (const p of players) map.set(p.key, { score: 0, played: 0, wins: 0, whites: 0, blacks: 0, lastColor: null, byes: 0, opponents: [], lastOpponent: null });
  const ordered = [...games].sort((a, b) => a.round - b.round || a.startedAt - b.startedAt);
  for (const g of ordered) {
    const w = map.get(g.white);
    if (!w) continue;
    if (g.black === null) {
      if (g.status === "done") { w.score += 1; w.byes += 1; }
      continue;
    }
    const b = map.get(g.black);
    if (!b) continue;
    w.whites++; w.lastColor = "w"; w.lastOpponent = g.black;
    b.blacks++; b.lastColor = "b"; b.lastOpponent = g.white;
    if (g.status !== "done" || g.result === "*") continue;
    const ws = scoreOf(g.result, true);
    const bs = 1 - ws;
    w.score += ws; b.score += bs;
    w.played++; b.played++;
    if (ws === 1) w.wins++;
    if (bs === 1) b.wins++;
    w.opponents.push({ key: g.black, points: ws });
    b.opponents.push({ key: g.white, points: bs });
  }
  return map;
}

export function computeStandings(format: Format, players: TPlayer[], games: TGame[], roundCount: number): Standing[] {
  const t = tallies(players, games);
  const scoreOfKey = (key: number) => t.get(key)?.score ?? 0;
  const rows = players.map((p) => {
    const me = t.get(p.key)!;
    const oppScores = me.opponents.map((o) => scoreOfKey(o.key));
    const bh = oppScores.reduce((s, v) => s + v, 0);
    const bhC1 = oppScores.length > 1 ? bh - Math.min(...oppScores) : bh;
    const sb = me.opponents.reduce((s, o) => s + o.points * scoreOfKey(o.key), 0);
    const tb: number[] =
      format === "swiss" ? [bhC1, bh, sb, me.wins]
      : format === "round_robin" ? [sb, me.wins, 0]
      : [sb, me.wins, bh];

    const roundResults: string[] = [];
    if (format !== "arena") {
      for (let r = 1; r <= roundCount; r++) {
        const g = games.find((x) => x.round === r && (x.white === p.key || x.black === p.key));
        if (!g) { roundResults.push(""); continue; }
        if (g.black === null) { roundResults.push(g.status === "done" ? "+ bye" : ""); continue; }
        const asWhite = g.white === p.key;
        const opp = asWhite ? g.black : g.white;
        if (g.status !== "done") { roundResults.push(`…${opp}${asWhite ? "w" : "b"}`); continue; }
        const s = scoreOf(g.result, asWhite);
        roundResults.push(`${s === 1 ? "+" : s === 0.5 ? "=" : "-"}${opp}${asWhite ? "w" : "b"}`);
      }
    }
    const history = games
      .filter((g) => g.status === "done" && g.black !== null && (g.white === p.key || g.black === p.key))
      .sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0))
      .map((g) => scoreOf(g.result, g.white === p.key));
    return { rank: 0, key: p.key, name: p.name, userId: p.userId, withdrawn: p.withdrawn, score: me.score, played: me.played, wins: me.wins, tiebreaks: tb, roundResults, history };
  });

  // Direct encounter (round robin): among players with the same score, points scored against each other.
  if (format === "round_robin") {
    const byScore = new Map<number, Standing[]>();
    for (const r of rows) byScore.set(r.score, [...(byScore.get(r.score) || []), r]);
    for (const group of byScore.values()) {
      if (group.length < 2) continue;
      const keys = new Set(group.map((r) => r.key));
      for (const r of group) {
        r.tiebreaks[2] = t.get(r.key)!.opponents.filter((o) => keys.has(o.key)).reduce((s, o) => s + o.points, 0);
      }
    }
  }

  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    for (let i = 0; i < a.tiebreaks.length; i++) if (b.tiebreaks[i] !== a.tiebreaks[i]) return b.tiebreaks[i] - a.tiebreaks[i];
    return a.key - b.key;
  });
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    const tied = prev && prev.score === row.score && prev.tiebreaks.every((v, j) => v === row.tiebreaks[j]);
    row.rank = tied ? prev.rank : i + 1;
  });
  return rows;
}

/* ------------------------------------------------------------------ */
/* Colors                                                              */
/* ------------------------------------------------------------------ */

/** Who gets white: the one with the bigger "owed white" (more blacks so far), then alternation, then rank. */
function assignColors(a: number, b: number, t: Map<number, Tally>, aRanksHigher: boolean): [number, number] {
  const ta = t.get(a)!, tb = t.get(b)!;
  const da = ta.whites - ta.blacks, db = tb.whites - tb.blacks;
  if (da !== db) return da < db ? [a, b] : [b, a];
  if (ta.lastColor !== tb.lastColor) {
    if (ta.lastColor === "b" || tb.lastColor === "w") return [a, b];
    if (tb.lastColor === "b" || ta.lastColor === "w") return [b, a];
  }
  return aRanksHigher ? [a, b] : [b, a];
}

/* ------------------------------------------------------------------ */
/* Swiss (Dutch-style, simplified)                                      */
/* ------------------------------------------------------------------ */

export interface RoundPairing { pairs: [number, number][]; bye: number | null }

export function pairSwissRound(players: TPlayer[], games: TGame[]): RoundPairing {
  const active = players.filter((p) => !p.withdrawn);
  const t = tallies(players, games);
  const played = new Set<string>();
  for (const g of games) if (g.black !== null) { played.add(`${g.white}-${g.black}`); played.add(`${g.black}-${g.white}`); }

  const ranked = [...active].sort((a, b) => (t.get(b.key)!.score - t.get(a.key)!.score) || a.key - b.key).map((p) => p.key);
  const score = (k: number) => t.get(k)!.score;

  const tryPair = (list: number[], allowRematch: boolean): [number, number][] | null => {
    let budget = 200_000;
    const solve = (rest: number[]): [number, number][] | null => {
      if (rest.length === 0) return [];
      if (--budget < 0) return null;
      const [p, ...others] = rest;
      // Dutch idea: in the same score group, top half meets bottom half.
      const group = rest.filter((k) => score(k) === score(p));
      const half = Math.max(1, Math.floor(group.length / 2));
      const ideal = group[half] ?? others[0];
      const idealIndex = others.indexOf(ideal);
      const candidates = others
        .map((k, i) => ({ k, i }))
        .filter(({ k }) => allowRematch || !played.has(`${p}-${k}`))
        .sort((x, y) => {
          const dx = Math.abs(score(p) - score(x.k)), dy = Math.abs(score(p) - score(y.k));
          if (dx !== dy) return dx - dy;
          return Math.abs(x.i - idealIndex) - Math.abs(y.i - idealIndex);
        });
      for (const { k } of candidates) {
        const sub = solve(others.filter((x) => x !== k));
        if (sub) return [[p, k], ...sub];
      }
      return null;
    };
    return solve(list);
  };

  const build = (allowRematch: boolean): RoundPairing | null => {
    if (ranked.length % 2 === 0) {
      const pairs = tryPair(ranked, allowRematch);
      return pairs ? { pairs, bye: null } : null;
    }
    // Bye: lowest ranked player who has not had one yet.
    const byeCandidates = [...ranked].reverse().sort((a, b) => t.get(a)!.byes - t.get(b)!.byes);
    for (const bye of byeCandidates) {
      const pairs = tryPair(ranked.filter((k) => k !== bye), allowRematch);
      if (pairs) return { pairs, bye };
    }
    return null;
  };

  const result = build(false) ?? build(true) ?? { pairs: [], bye: null };
  const rankIndex = new Map(ranked.map((k, i) => [k, i]));
  result.pairs = result.pairs.map(([a, b]) => assignColors(a, b, t, rankIndex.get(a)! < rankIndex.get(b)!));
  return result;
}

/* ------------------------------------------------------------------ */
/* Round robin (circle method / Berger tables)                          */
/* ------------------------------------------------------------------ */

/** All rounds for `cycles` full round robins; the second cycle swaps colors. */
export function roundRobinSchedule(keys: number[], cycles: number): RoundPairing[] {
  const list: (number | null)[] = [...keys];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const rounds: RoundPairing[] = [];
  const base: RoundPairing[] = [];
  let arr = [...list];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    let bye: number | null = null;
    for (let i = 0; i < n / 2; i++) {
      let a = arr[i], b = arr[n - 1 - i];
      if (i === 0 && r % 2 === 1) [a, b] = [b, a]; // alternate colors of the fixed player
      if (a === null || b === null) { bye = (a ?? b) as number; continue; }
      pairs.push(i % 2 === 0 || i === 0 ? [a, b] : [b, a]);
    }
    base.push({ pairs, bye });
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }
  for (let c = 0; c < cycles; c++) {
    for (const round of base) {
      rounds.push({ bye: round.bye, pairs: round.pairs.map(([w, b]) => (c % 2 === 0 ? [w, b] : [b, w]) as [number, number]) });
    }
  }
  return rounds;
}

/* ------------------------------------------------------------------ */
/* Arena                                                                */
/* ------------------------------------------------------------------ */

/**
 * Pair waiting players at random, never against the opponent of their previous
 * game (they wait for someone else instead). Returns [white, black] pairs.
 */
export function pairArena(waiting: number[], players: TPlayer[], games: TGame[], random = Math.random): [number, number][] {
  const t = tallies(players, games);
  const pool = [...waiting].sort(() => random() - 0.5);
  const pairs: [number, number][] = [];
  const used = new Set<number>();
  for (const a of pool) {
    if (used.has(a)) continue;
    const b = pool.find((k) => k !== a && !used.has(k) && t.get(a)?.lastOpponent !== k && t.get(k)?.lastOpponent !== a);
    if (b === undefined) continue;
    used.add(a); used.add(b);
    pairs.push(assignColors(a, b, t, t.get(a)!.score >= t.get(b)!.score));
  }
  return pairs;
}
