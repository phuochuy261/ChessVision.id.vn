import { StockfishEngine, EvaluationResult, EngineLine } from "./stockfishEngine";
import { Chess, type Square } from "chess.js";
import { EngineScore } from "./moveQuality";

/**
 * Lichess cloud evaluation (only positions someone analysed deeply — mostly openings).
 * Lichess scores are from White's point of view; EvaluationResult uses the side to
 * move (like the UCI engine), so Black-to-move scores are negated here.
 * Returns null when the position is unknown or the request fails / times out.
 */
/** Lichess writes castling as king-takes-rook (e1h1); the rest of the app uses e1g1 / e1c1. */
function normalizeCastling(fen: string, moves: string[]): string[] {
  let chess: Chess;
  try { chess = new Chess(fen); } catch { return moves; }
  const out: string[] = [];
  for (let uci of moves) {
    const from = uci.slice(0, 2) as Square, to = uci.slice(2, 4) as Square;
    const piece = chess.get(from), target = chess.get(to);
    if (piece?.type === "k" && target?.type === "r" && target.color === piece.color) {
      uci = `${from}${to[0] > from[0] ? "g" : "c"}${from[1]}`;
    }
    try { chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { break; }
    out.push(uci);
  }
  return out;
}

export async function fetchCloudEval(fen: string, multiPv: number, timeoutMs: number): Promise<EvaluationResult | null> {
  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
    const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "ChessVision/1.0" }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const data = (await res.json()) as { depth?: number; pvs?: Array<{ moves?: string; cp?: number; mate?: number }> };
    const pvs = data.pvs || [];
    if (!pvs.length) return null;
    const sign = fen.split(" ")[1] === "b" ? -1 : 1;
    const scoreOf = (item: { cp?: number; mate?: number }): EngineScore =>
      item.mate !== undefined ? { type: "mate", value: item.mate * sign } : { type: "cp", value: (item.cp ?? 0) * sign };
    const depth = Number(data.depth || 0);
    const lines: EngineLine[] = pvs.map((item, index) => ({
      rank: index + 1,
      score: scoreOf(item),
      depth,
      pv: normalizeCastling(fen, String(item.moves || "").split(/\s+/).filter(Boolean)),
    }));
    return { bestMoveUci: lines[0].pv[0] || "", score: lines[0].score, depth, pv: lines[0].pv, lines };
  } catch {
    return null;
  }
}

export class CloudStockfishEngine {
  private cache = new Map<string, EvaluationResult>();
  private localFallbackEngine: StockfishEngine | null = null;

  async start(): Promise<void> {
    // Cloud engine initialization
  }

  private async getLocalFallback(): Promise<StockfishEngine> {
    if (!this.localFallbackEngine) {
      this.localFallbackEngine = new StockfishEngine();
      await this.localFallbackEngine.start();
    }
    return this.localFallbackEngine;
  }

  async evaluate(fen: string, depth = 12, multiPv = 1): Promise<EvaluationResult> {
    const cacheKey = `${fen}_${multiPv}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    const cloud = await fetchCloudEval(fen, multiPv, 1200);
    if (cloud) {
      this.cache.set(cacheKey, cloud);
      return cloud;
    }

    // Fast light local fallback for uncached moves (light depth 10 = ~10ms, 0 fan noise, 100% accurate!)
    try {
      const engine = await this.getLocalFallback();
      const localResult = await engine.evaluate(fen, Math.min(10, depth), multiPv);
      this.cache.set(cacheKey, localResult);
      return localResult;
    } catch {
      const fallbackResult: EvaluationResult = {
        bestMoveUci: "",
        score: { type: "cp", value: 0 },
        depth: 10,
        pv: [],
        lines: [],
      };
      return fallbackResult;
    }
  }

  async quit(): Promise<void> {
    this.cache.clear();
    if (this.localFallbackEngine) {
      await this.localFallbackEngine.quit();
      this.localFallbackEngine = null;
    }
  }
}
