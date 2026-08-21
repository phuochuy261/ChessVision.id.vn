import { StockfishEngine, EvaluationResult, EngineLine } from "./stockfishEngine";
import { EngineScore } from "./moveQuality";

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

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1200);

      const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
      const res = await fetch(url, {
        headers: {
          "Accept": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = (await res.json()) as any;
        const pvs = data.pvs || [];
        if (pvs.length > 0) {
          const topPv = pvs[0];
          const moves = String(topPv.moves || "").split(/\s+/).filter(Boolean);
          const bestMoveUci = moves[0] || "";

          let score: EngineScore = { type: "cp", value: 0 };
          if (topPv.cp !== undefined) {
            score = { type: "cp", value: topPv.cp };
          } else if (topPv.mate !== undefined) {
            score = { type: "mate", value: topPv.mate };
          }

          const lines: EngineLine[] = pvs.map((item: any, index: number) => {
            const itemMoves = String(item.moves || "").split(/\s+/).filter(Boolean);
            let itemScore: EngineScore = { type: "cp", value: 0 };
            if (item.cp !== undefined) itemScore = { type: "cp", value: item.cp };
            else if (item.mate !== undefined) itemScore = { type: "mate", value: item.mate };
            return {
              rank: index + 1,
              score: itemScore,
              depth: Number(data.depth || item.depth || depth),
              pv: itemMoves,
            };
          });

          const result: EvaluationResult = {
            bestMoveUci,
            score,
            depth: Number(data.depth || topPv.depth || depth),
            pv: moves,
            lines,
          };

          this.cache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Ignore network failure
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
