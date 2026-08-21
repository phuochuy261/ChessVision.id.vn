export type MoveQuality =
  | "Book"
  | "Brilliant"
  | "Great"
  | "Best"
  | "Excellent"
  | "Good"
  | "Miss"
  | "Inaccuracy"
  | "Mistake"
  | "Blunder";

export interface EngineScore {
  type: "cp" | "mate";
  /** UCI score from the side to move */
  value: number;
}

/** Convert UCI score (side-to-move) to white-centric centipawns (mate clamped). */
export function toWhiteCentipawns(score: EngineScore, sideToMove: "w" | "b"): number {
  let cp: number;
  if (score.type === "mate") {
    if (score.value === 0) {
      cp = 0;
    } else {
      cp = score.value > 0 ? 10000 - score.value * 10 : -10000 - score.value * 10;
    }
  } else {
    cp = score.value;
  }

  return sideToMove === "w" ? cp : -cp;
}

export function formatEvalDisplay(whiteCp: number): { evalType: "cp" | "mate"; evalScore: number } {
  if (Math.abs(whiteCp) >= 9000) {
    const mateIn = whiteCp > 0 ? Math.max(1, Math.round((10000 - whiteCp) / 10)) : -Math.max(1, Math.round((10000 + whiteCp) / 10));
    return { evalType: "mate", evalScore: mateIn };
  }
  return { evalType: "cp", evalScore: Math.round(whiteCp) };
}

export function centipawnLoss(whiteCpBefore: number, whiteCpAfter: number, color: "w" | "b"): number {
  if (color === "w") {
    return Math.max(0, whiteCpBefore - whiteCpAfter);
  }
  return Math.max(0, whiteCpAfter - whiteCpBefore);
}

/** Convert a white-centric evaluation in centipawns to White's winning percentage (0..100%). Formula: Win% = 1 / (1 + 10^(-Eval/4)) * 100% */
export function whiteWinPercent(whiteCp: number): number {
  const evalPawns = Math.max(-20, Math.min(20, whiteCp / 100));
  return (1 / (1 + Math.pow(10, -evalPawns / 4))) * 100;
}

/** Player's winning percentage (0..100%) from side to move's perspective. */
export function playerWinPercent(whiteCp: number, color: "w" | "b"): number {
  const win = whiteWinPercent(whiteCp);
  return color === "w" ? win : 100 - win;
}

export function classifyMoveQuality(options: {
  winPercentLoss: number;
  isBook?: boolean;
  isBrilliant?: boolean;
  isOnlyMove?: boolean;
  isBestMove?: boolean;
  isMiss?: boolean;
  outcomeCollapsed?: boolean;
  chanceBefore?: number;
  chanceAfter?: number;
}): MoveQuality {
  const {
    winPercentLoss,
    isBook = false,
    isBrilliant = false,
    isOnlyMove = false,
    isBestMove = false,
    isMiss = false,
    outcomeCollapsed = false,
    chanceBefore = 50,
    chanceAfter = 50,
  } = options;

  if (isBook) return "Book";
  if (isBrilliant) return "Brilliant";
  if (isOnlyMove && winPercentLoss <= 4.0) return "Great";
  if (isBestMove || winPercentLoss <= 1.2) return "Best";
  if (winPercentLoss <= 3.5) return "Excellent";
  if (winPercentLoss <= 7.5) return "Good";
  if (isMiss) return "Miss";

  // When player is already winning overwhelmingly (chanceBefore >= 82%) and stays comfortably ahead (chanceAfter >= 65%), do not label as Blunder
  const stillWinningComfortably = chanceBefore >= 82.0 && chanceAfter >= 65.0;
  if (stillWinningComfortably) {
    return winPercentLoss <= 16.0 ? "Inaccuracy" : "Mistake";
  }

  if (winPercentLoss <= 14.0) return "Inaccuracy";
  if (winPercentLoss <= 22.0 && !outcomeCollapsed) return "Mistake";

  return "Blunder";
}

/** Chess.com accuracy based on lost winning chances. */
export function moveAccuracy(whiteCpBefore: number, whiteCpAfter: number, color: "w" | "b"): number {
  const before = playerWinPercent(whiteCpBefore, color);
  const after = playerWinPercent(whiteCpAfter, color);
  const winPercentLoss = Math.max(0, before - after);
  const raw = 103.1668 * Math.exp(-0.04354 * winPercentLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function moveAccuracyFromWdlLoss(loss: number): number {
  const percentLoss = Math.max(0, Math.min(1, loss)) * 100;
  const raw = 103.1668 * Math.exp(-0.04354 * percentLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function averageAccuracy(values: number[]): number {
  if (values.length === 0) return 100;
  const sum = values.reduce((acc, value) => acc + value, 0);
  return Math.round((sum / values.length) * 10) / 10;
}

export function emptyQualityCounts() {
  return {
    blunderCount: 0,
    mistakeCount: 0,
    inaccuracyCount: 0,
    bestCount: 0,
    excellentCount: 0,
    goodCount: 0,
    bookCount: 0,
  };
}

export function incrementQuality(
  counts: ReturnType<typeof emptyQualityCounts>,
  quality: MoveQuality
): void {
  switch (quality) {
    case "Book":
      counts.bookCount += 1;
      break;
    case "Brilliant":
      counts.bestCount += 1;
      break;
    case "Great":
      counts.excellentCount += 1;
      break;
    case "Best":
      counts.bestCount += 1;
      break;
    case "Excellent":
      counts.excellentCount += 1;
      break;
    case "Good":
      counts.goodCount += 1;
      break;
    case "Inaccuracy":
    case "Miss":
      counts.inaccuracyCount += 1;
      break;
    case "Mistake":
      counts.mistakeCount += 1;
      break;
    case "Blunder":
      counts.blunderCount += 1;
      break;
  }
}
