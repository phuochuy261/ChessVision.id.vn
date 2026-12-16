import { Chess } from 'chess.js';

/**
 * Stockfish 18 (lite, single-threaded WASM) running in a Web Worker on the player's own CPU.
 * One engine is shared by the whole app; a new request stops the search in progress, so a
 * player who keeps moving never waits behind an outdated position.
 */

export interface EngineScore { type: 'cp' | 'mate'; value: number }
export interface EngineLine { rank: number; score: EngineScore; depth: number; pv: string[]; bestMove: string }
export interface BrowserAnalysis {
  bestMoveUci: string;
  bestMove: string;
  /** What the engine itself would play (bestMoveUci may differ when noise picks another move). */
  engineBestMoveUci: string;
  depth: number;
  score: EngineScore;
  lines: EngineLine[];
}
export interface AnalyzeOptions {
  depth?: number;
  /** Hard cap on thinking time. */
  movetime?: number;
  multiPv?: number;
  /** 0–20; below 20 the engine plays weaker on purpose. */
  skillLevel?: number;
  /** Chance (0–1) of playing a random legal move, for the easiest bots. */
  noise?: number;
}

const ENGINE_URL = '/engine/stockfish-18-lite-single.js';

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let listeners: Array<(line: string) => void> = [];
/** The search in progress; a new analyze() waits for it to stop. */
let running: Promise<unknown> = Promise.resolve();
let generation = 0;

function send(command: string) {
  worker?.postMessage(command);
}

function waitFor(predicate: (line: string) => boolean, onLine?: (line: string) => void): Promise<string> {
  return new Promise((resolve) => {
    const listener = (line: string) => {
      onLine?.(line);
      if (!predicate(line)) return;
      listeners = listeners.filter((item) => item !== listener);
      resolve(line);
    };
    listeners.push(listener);
  });
}

function boot(): Promise<void> {
  if (ready) return ready;
  ready = new Promise<void>((resolve, reject) => {
    try {
      worker = new Worker(ENGINE_URL);
    } catch (error) {
      ready = null;
      reject(error);
      return;
    }
    worker.onmessage = (event: MessageEvent) => {
      const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (trimmed) [...listeners].forEach((listener) => listener(trimmed));
      }
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      ready = null;
      listeners = [];
      reject(new Error('Không khởi động được Stockfish trên trình duyệt'));
    };
    void (async () => {
      send('uci');
      await waitFor((line) => line === 'uciok');
      send('setoption name Hash value 32');
      send('isready');
      await waitFor((line) => line === 'readyok');
      resolve();
    })();
  });
  return ready;
}

/** Load the engine ahead of time (≈7 MB, cached by the browser after the first visit). */
export function preloadBrowserEngine() {
  void boot().catch(() => undefined);
}

/** Stop whatever the engine is thinking about (its result is thrown away). */
export function stopBrowserEngine() {
  generation += 1;
  if (worker) send('stop');
}

export async function analyzeInBrowser(fen: string, options: AnalyzeOptions = {}): Promise<BrowserAnalysis> {
  await boot();
  const myGeneration = ++generation;
  // Ask the previous search to finish now and wait for its bestmove before starting.
  send('stop');
  await running.catch(() => undefined);
  if (myGeneration !== generation) throw new Error('superseded');

  const job = (async () => {
    const depth = Math.max(1, Math.min(30, options.depth ?? 14));
    const movetime = Math.max(50, Math.min(15000, options.movetime ?? 1500));
    const multiPv = Math.max(1, Math.min(5, options.multiPv ?? 1));
    const skill = Math.max(0, Math.min(20, options.skillLevel ?? 20));
    const lines = new Map<number, Omit<EngineLine, 'bestMove'>>();

    send(`setoption name Skill Level value ${skill}`);
    send(`setoption name MultiPV value ${multiPv}`);
    send(`position fen ${fen}`);
    send(`go depth ${depth} movetime ${movetime}`);
    const bestLine = await waitFor((line) => line.startsWith('bestmove'), (line) => {
      if (!line.startsWith('info ') || !line.includes(' pv ')) return;
      const score = line.match(/\bscore (cp|mate) (-?\d+)/);
      if (!score || line.includes(' lowerbound') || line.includes(' upperbound')) return;
      const rank = Number(line.match(/\bmultipv (\d+)/)?.[1] || 1);
      lines.set(rank, {
        rank,
        score: { type: score[1] as 'cp' | 'mate', value: Number(score[2]) },
        depth: Number(line.match(/\bdepth (\d+)/)?.[1] || 0),
        pv: line.slice(line.indexOf(' pv ') + 4).trim().split(/\s+/),
      });
    });
    return { bestLine, lines };
  })();
  running = job;
  const { bestLine, lines } = await job;
  if (myGeneration !== generation) throw new Error('superseded');

  const engineBest = bestLine.split(/\s+/)[1] || '';
  const bestMoveUci = engineBest === '(none)' ? '' : engineBest;
  let chosen = bestMoveUci;
  if (options.noise && Math.random() < options.noise) {
    const legal = new Chess(fen).moves({ verbose: true });
    if (legal.length) {
      const pick = legal[Math.floor(Math.random() * legal.length)];
      chosen = `${pick.from}${pick.to}${pick.promotion || ''}`;
    }
  }
  const sorted = [...lines.values()].sort((a, b) => a.rank - b.rank)
    .map((line) => ({ ...line, bestMove: toSan(fen, line.pv[0]) }));
  return {
    bestMoveUci: chosen,
    bestMove: toSan(fen, chosen),
    engineBestMoveUci: bestMoveUci,
    depth: sorted[0]?.depth ?? 0,
    score: sorted[0]?.score ?? { type: 'cp', value: 0 },
    lines: sorted,
  };
}

function toSan(fen: string, uci?: string) {
  if (!uci) return '';
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' })?.san ?? uci;
  } catch {
    return uci;
  }
}
