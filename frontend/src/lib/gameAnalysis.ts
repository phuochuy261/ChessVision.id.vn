import { useSyncExternalStore } from 'react';
import { Chess } from 'chess.js';
import { api } from './api';
import { analyzeInBrowser, type BrowserAnalysis } from './browserEngine';

/**
 * Full-game analysis. With the on-device engine, every position is searched in the browser
 * first and the results are sent along, so the server (a small shared CPU) only classifies
 * the moves instead of running Stockfish on the whole game. That was the slow part.
 */

export interface AnalysisProgress { done: number; total: number }

let progress: AnalysisProgress | null = null;
const listeners = new Set<() => void>();
const setProgress = (value: AnalysisProgress | null) => { progress = value; listeners.forEach((l) => l()); };

/** Current full-game analysis progress (null when none is running). */
export function useAnalysisProgress() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => progress);
}

/** Every distinct position of the game, in order (start position included). */
function positionsOf(pgn: string): string[] {
  const game = new Chess();
  game.loadPgn(pgn);
  const history = game.history({ verbose: true });
  const fens = history.length ? [history[0].before, ...history.map((m) => m.after)] : [game.fen()];
  return [...new Set(fens)];
}

const DEPTH = 14;
const MOVETIME_MS = 700;

async function evaluateInBrowser(pgn: string) {
  let fens: string[];
  try { fens = positionsOf(pgn); } catch { return undefined; } // let the server report the PGN error
  const evaluations: Record<string, Pick<BrowserAnalysis, 'depth' | 'lines'>> = {};
  setProgress({ done: 0, total: fens.length });
  for (let i = 0; i < fens.length; i++) {
    const fen = fens[i];
    const chess = new Chess(fen);
    if (!chess.isGameOver()) {
      const result = await analyzeInBrowser(fen, { depth: DEPTH, movetime: MOVETIME_MS, multiPv: 2 });
      evaluations[fen] = { depth: result.depth, lines: result.lines.map(({ rank, score, depth, pv }) => ({ rank, score, depth, pv, bestMove: '' })) };
    }
    setProgress({ done: i + 1, total: fens.length });
  }
  return evaluations;
}

/** Analyses a PGN and returns the saved game (as POST /api/games/analyze does). */
export async function analyzeGame(pgn: string, engineSource: 'offline' | 'online' = 'offline') {
  try {
    let evaluations: Awaited<ReturnType<typeof evaluateInBrowser>>;
    if (engineSource === 'offline') {
      // If the browser engine cannot run (old browser, no WebAssembly), the server does it all.
      evaluations = await evaluateInBrowser(pgn).catch(() => undefined);
    }
    setProgress(progress && { ...progress, done: progress.total });
    const res = await api.post('/api/games/analyze', { pgn, engineSource, ...(evaluations ? { evaluations } : {}) });
    return res;
  } finally {
    setProgress(null);
  }
}
