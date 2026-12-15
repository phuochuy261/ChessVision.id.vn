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
      // "mate 0": the side to move is already checkmated (stalemate is "cp 0").
      cp = -10000;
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

/**
 * White's expected score in % (0..100) for a white-centric evaluation.
 * Logistic curve fitted on real games (the public Lichess model, also how
 * Chess.com's "Expected Points" behave): +1 pawn ≈ 59%, +3 ≈ 75%, +5 ≈ 86%.
 * Evaluations are capped at ±10 pawns, so a forced mate counts as ≈ 97.5%.
 */
export function whiteWinPercent(whiteCp: number): number {
  const cp = Math.max(-1000, Math.min(1000, whiteCp));
  return 100 / (1 + Math.exp(-0.00368208 * cp));
}

/** Player's winning percentage (0..100%) from side to move's perspective. */
export function playerWinPercent(whiteCp: number, color: "w" | "b"): number {
  const win = whiteWinPercent(whiteCp);
  return color === "w" ? win : 100 - win;
}

/**
 * Chess.com "Classification V2" thresholds on expected points lost
 * (here in %: 0.02 expected points = 2%):
 *   Best = engine's top move, Excellent ≤ 2, Good ≤ 5, Inaccuracy ≤ 10,
 *   Mistake ≤ 20, Blunder > 20.
 * Book / Brilliant / Great / Miss are special labels checked first.
 */
export const EXPECTED_POINTS_LIMITS = { excellent: 2, good: 5, inaccuracy: 10, mistake: 20 } as const;

export function classifyMoveQuality(options: {
  winPercentLoss: number;
  isBook?: boolean;
  isBrilliant?: boolean;
  isOnlyMove?: boolean;
  isBestMove?: boolean;
  isMiss?: boolean;
}): MoveQuality {
  const { winPercentLoss: loss, isBook = false, isBrilliant = false, isOnlyMove = false, isBestMove = false, isMiss = false } = options;

  if (isBook) return "Book";
  if (isBrilliant) return "Brilliant";
  if (isOnlyMove) return "Great";
  if (isBestMove) return "Best";
  if (loss <= EXPECTED_POINTS_LIMITS.excellent) return "Excellent";
  if (loss <= EXPECTED_POINTS_LIMITS.good) return "Good";
  if (isMiss) return "Miss";
  if (loss <= EXPECTED_POINTS_LIMITS.inaccuracy) return "Inaccuracy";
  if (loss <= EXPECTED_POINTS_LIMITS.mistake) return "Mistake";
  return "Blunder";
}

/**
 * Accuracy of one move from the mover's win% before and after it
 * (public Lichess formula; Chess.com's CAPS2 is not published but follows the
 * same idea). Includes Lichess' +1 "uncertainty bonus" for imperfect analysis.
 */
export function accuracyFromWinPercents(before: number, after: number): number {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

export function moveAccuracy(whiteCpBefore: number, whiteCpAfter: number, color: "w" | "b"): number {
  return accuracyFromWinPercents(playerWinPercent(whiteCpBefore, color), playerWinPercent(whiteCpAfter, color));
}

function standardDeviation(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
}

/**
 * Game accuracy per side (Lichess algorithm): the average of a volatility-
 * weighted mean and a harmonic mean of the move accuracies. Calm positions
 * count less, and a single blunder pulls the score down much more than a
 * plain average would — close to how Chess.com's numbers feel.
 *
 * @param whiteWinPercents White's win% for the start position and after every ply.
 */
export function gameAccuracy(whiteWinPercents: number[], startColor: "w" | "b"): { white: number | null; black: number | null } {
  if (whiteWinPercents.length < 2) return { white: null, black: null };
  const windowSize = Math.max(2, Math.min(8, Math.floor(whiteWinPercents.length / 10)));
  const windows: number[][] = [];
  for (let i = 0; i < windowSize - 2; i += 1) windows.push(whiteWinPercents.slice(0, windowSize));
  for (let i = 0; i + windowSize <= whiteWinPercents.length; i += 1) windows.push(whiteWinPercents.slice(i, i + windowSize));
  const weights = windows.map((xs) => Math.max(0.5, Math.min(12, standardDeviation(xs))));

  const perSide: Record<"w" | "b", Array<{ accuracy: number; weight: number }>> = { w: [], b: [] };
  for (let i = 0; i + 1 < whiteWinPercents.length; i += 1) {
    const color: "w" | "b" = (i % 2 === 0) === (startColor === "w") ? "w" : "b";
    const prev = whiteWinPercents[i];
    const next = whiteWinPercents[i + 1];
    const accuracy = color === "w" ? accuracyFromWinPercents(prev, next) : accuracyFromWinPercents(100 - prev, 100 - next);
    perSide[color].push({ accuracy, weight: weights[i] ?? weights[weights.length - 1] ?? 1 });
  }

  const combine = (items: Array<{ accuracy: number; weight: number }>) => {
    if (!items.length) return null;
    const weightSum = items.reduce((a, item) => a + item.weight, 0);
    const weighted = items.reduce((a, item) => a + item.accuracy * item.weight, 0) / weightSum;
    const harmonic = items.length / items.reduce((a, item) => a + 1 / Math.max(item.accuracy, 0.0001), 0);
    return Math.round(((weighted + harmonic) / 2) * 10) / 10;
  };
  return { white: combine(perSide.w), black: combine(perSide.b) };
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
