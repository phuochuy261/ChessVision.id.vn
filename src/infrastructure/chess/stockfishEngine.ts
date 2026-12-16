import { ChildProcessWithoutNullStreams, spawn } from "child_process";
import fs from "fs";
import path from "path";
import { EngineScore } from "./moveQuality";

export interface EvaluationResult {
  bestMoveUci: string;
  score: EngineScore;
  depth: number;
  pv: string[];
  wdl?: EngineWdl;
  lines: EngineLine[];
}

export interface EngineWdl {
  win: number;
  draw: number;
  loss: number;
}

export interface EngineLine {
  rank: number;
  score: EngineScore;
  depth: number;
  pv: string[];
  wdl?: EngineWdl;
}

/**
 * Stockfish UCI engine wrapper (WASM lite-single via Node child process).
 */
export class StockfishEngine {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buffer = "";
  private pending: Array<{
    predicate: (line: string) => boolean;
    resolve: (line: string) => void;
    reject: (err: Error) => void;
  }> = [];
  private lastScore: EngineScore = { type: "cp", value: 0 };
  private lastPv: string[] = [];
  private lastDepth = 0;
  private lines = new Map<number, EngineLine>();
  private started = false;
  // Thời gian tối đa cho mỗi nước nếu chưa đạt depth (ms). Mặc định 2000ms (2 giây).
  private readonly maxMoveTimeMs: number = Math.max(
    500,
    Math.min(10000, parseInt(process.env.STOCKFISH_MOVETIME || "2000", 10) || 2000)
  );

  async start(): Promise<void> {
    if (this.started) return;

    const enginePath =
      process.env.STOCKFISH_PATH ||
      path.join(
        process.cwd(),
        "node_modules",
        "stockfish",
        "bin",
        "stockfish-18-lite-single.js"
      );

    // A native binary (stockfish.exe locally, /usr/games/stockfish in Docker) is several
    // times faster than the WASM build; use the bundled WASM when the binary is missing.
    let resolvedPath = enginePath;
    if (process.env.STOCKFISH_PATH && !fs.existsSync(enginePath)) {
      resolvedPath = path.join(process.cwd(), "node_modules", "stockfish", "bin", "stockfish-18-lite-single.js");
    }
    const isNative = ![".js", ".mjs", ".cjs"].includes(path.extname(resolvedPath).toLowerCase());
    this.proc = spawn(isNative ? resolvedPath : process.execPath, isNative ? [] : [resolvedPath], {
      stdio: ["pipe", "pipe", "pipe"],
      cwd: isNative ? path.dirname(resolvedPath) : process.cwd(),
    });

    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk: string) => this.onData(chunk));
    this.proc.stderr.setEncoding("utf8");
    this.proc.stderr.on("data", () => {
      // Ignore engine noise
    });
    this.proc.on("exit", () => {
      this.started = false;
      this.proc = null;
      for (const p of this.pending) {
        p.reject(new Error("Stockfish process exited unexpectedly"));
      }
      this.pending = [];
    });

    this.started = true;

    await this.waitForLine((line) => line.includes("Stockfish") || line === "uciok", 10000).catch(
      () => undefined
    );

    this.send("uci");
    await this.waitForLine((line) => line === "uciok", 15000);
    const threads = Math.max(1, parseInt(process.env.STOCKFISH_THREADS || "8", 10) || 8);
    const hash = Math.max(16, parseInt(process.env.STOCKFISH_HASH || "512", 10) || 512);
    if (isNative) this.send(`setoption name Threads value ${threads}`);
    this.send(`setoption name Hash value ${hash}`);
    this.send("setoption name UCI_ShowWDL value true");
    // Khởi động ván mới 1 lần duy nhất - không gọi lại trong mỗi evaluate()
    this.send("ucinewgame");
    this.send("isready");
    await this.waitForLine((line) => line === "readyok", 15000);
  }

  async evaluate(fen: string, depth: number, multiPv = 1, skillLevel = 20, moveTimeMs?: number): Promise<EvaluationResult> {
    if (!this.started) {
      await this.start();
    }

    this.lastScore = { type: "cp", value: 0 };
    this.lastPv = [];
    this.lastDepth = 0;
    this.lines.clear();

    // KHÔNG gọi ucinewgame/isready mỗi lần - giữ nguyên hash table để tái sử dụng
    this.send(`position fen ${fen}`);
    const skill = Math.max(0, Math.min(20, skillLevel));
    this.send(`setoption name Skill Level value ${skill}`);
    this.send(`setoption name UCI_LimitStrength value ${skill < 20 ? "true" : "false"}`);
    this.send(`setoption name MultiPV value ${Math.max(1, Math.min(5, multiPv))}`);

    // Gửi lệnh go depth kèm movetime.
    // Stockfish sẽ dừng NGAY KHI đạt depth (thường chỉ 50ms - 300ms/nước),
    // hoặc tối đa maxMoveTimeMs (2000ms) nếu vị trí quá phức tạp.
    const moveTime = moveTimeMs ? Math.max(100, Math.min(15000, moveTimeMs)) : this.maxMoveTimeMs;
    this.send(`go depth ${depth} movetime ${moveTime}`);

    // Timeout chờ kết quả = movetime + 5 giây buffer
    const waitTimeout = moveTime + 5000;
    const bestLine = await this.waitForLine((line) => line.startsWith("bestmove"), waitTimeout);
    const parts = bestLine.split(/\s+/);
    const bestMoveUci = parts[1] && parts[1] !== "(none)" ? parts[1] : "";

    const lines = [...this.lines.values()].sort((a, b) => a.rank - b.rank);
    const primary = lines[0];
    return {
      bestMoveUci,
      score: primary?.score || this.lastScore,
      depth: primary?.depth || this.lastDepth || depth,
      pv: primary?.pv || this.lastPv,
      wdl: primary?.wdl,
      lines,
    };
  }

  async quit(): Promise<void> {
    if (!this.proc) return;
    try {
      this.send("quit");
    } catch {
      // ignore
    }
    this.proc.kill();
    this.proc = null;
    this.started = false;
  }

  private send(cmd: string): void {
    if (!this.proc || !this.proc.stdin.writable) {
      throw new Error("Stockfish is not running");
    }
    this.proc.stdin.write(cmd + "\n");
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() || "";

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      this.handleLine(line);

      const idx = this.pending.findIndex((p) => p.predicate(line));
      if (idx >= 0) {
        const [item] = this.pending.splice(idx, 1);
        item.resolve(line);
      }
    }
  }

  private handleLine(line: string): void {
    if (!line.startsWith("info ")) return;

    const scoreMatch = line.match(/\bscore (cp|mate) (-?\d+)/);
    if (scoreMatch) {
      // Prefer multipv 1 (or lines without multipv)
      const multipvMatch = line.match(/\bmultipv (\d+)/);
      if (!multipvMatch || multipvMatch[1] === "1") {
        this.lastScore = {
          type: scoreMatch[1] as "cp" | "mate",
          value: parseInt(scoreMatch[2], 10),
        };
      }
    }

    const depthMatch = line.match(/\bdepth (\d+)/);
    if (depthMatch) {
      this.lastDepth = parseInt(depthMatch[1], 10);
    }

    const pvIndex = line.indexOf(" pv ");
    if (pvIndex >= 0) {
      this.lastPv = line
        .slice(pvIndex + 4)
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    }

    if (scoreMatch && pvIndex >= 0) {
      const rank = parseInt(line.match(/\bmultipv (\d+)/)?.[1] || "1", 10);
      const depth = parseInt(line.match(/\bdepth (\d+)/)?.[1] || "0", 10);
      const wdlMatch = line.match(/\bwdl (\d+) (\d+) (\d+)/);
      const engineLine: EngineLine = {
        rank,
        score: { type: scoreMatch[1] as "cp" | "mate", value: parseInt(scoreMatch[2], 10) },
        depth,
        pv: line.slice(pvIndex + 4).trim().split(/\s+/).filter(Boolean),
        wdl: wdlMatch ? {
          win: parseInt(wdlMatch[1], 10),
          draw: parseInt(wdlMatch[2], 10),
          loss: parseInt(wdlMatch[3], 10),
        } : undefined,
      };
      const existing = this.lines.get(rank);
      if (!existing || engineLine.depth >= existing.depth) this.lines.set(rank, engineLine);
    }
  }

  private waitForLine(predicate: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = this.pending.filter((p) => p.resolve !== onResolve);
        reject(new Error("Timeout waiting for Stockfish response"));
      }, timeoutMs);

      const onResolve = (line: string) => {
        clearTimeout(timer);
        resolve(line);
      };

      this.pending.push({
        predicate,
        resolve: onResolve,
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
    });
  }
}

export function sideToMoveFromFen(fen: string): "w" | "b" {
  const parts = fen.split(" ");
  return parts[1] === "b" ? "b" : "w";
}

export function uciToSan(fen: string, uci: string): string {
  if (!uci || uci === "(none)" || uci.length < 4) return uci || "";
  try {
    // Lazy require to avoid circular issues; chess.js is CJS/ESM friendly
    const { Chess } = require("chess.js") as typeof import("chess.js");
    const chess = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const move = chess.move({ from, to, promotion });
    return move?.san || uci;
  } catch {
    return uci;
  }
}

/**
 * One long-lived engine for quick position requests (hints, computer moves, puzzle checks).
 * Starting Stockfish costs far more than a short search on a small server, so requests share
 * this process and run one after another.
 */
let sharedEngine: StockfishEngine | null = null;
let sharedQueue: Promise<unknown> = Promise.resolve();

export function withSharedEngine<T>(task: (engine: StockfishEngine) => Promise<T>): Promise<T> {
  const run = sharedQueue.catch(() => undefined).then(async () => {
    if (!sharedEngine) sharedEngine = new StockfishEngine();
    try {
      return await task(sharedEngine);
    } catch (error) {
      // A crashed or stuck engine is replaced on the next request.
      const broken = sharedEngine;
      sharedEngine = null;
      await broken?.quit().catch(() => undefined);
      throw error;
    }
  });
  sharedQueue = run;
  return run;
}
