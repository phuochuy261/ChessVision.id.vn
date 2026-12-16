import { IGameRepository, GameWithMoves } from "../repositories/IGameRepository";
import { IAnalysisRepository } from "../repositories/IAnalysisRepository";
import { IStatisticsRepository } from "../repositories/IStatisticsRepository";
import { parsePgn } from "../../infrastructure/chess/pgnParser";
import {
  StockfishEngine,
  EngineWdl,
  EvaluationResult,
  sideToMoveFromFen,
  uciToSan,
} from "../../infrastructure/chess/stockfishEngine";
import { CloudStockfishEngine, fetchCloudEval } from "../../infrastructure/chess/cloudStockfishEngine";
import {
  averageAccuracy,
  centipawnLoss,
  classifyMoveQuality,
  emptyQualityCounts,
  formatEvalDisplay,
  gameAccuracy,
  incrementQuality,
  moveAccuracy,
  playerWinPercent,
  toWhiteCentipawns,
  whiteWinPercent,
} from "../../infrastructure/chess/moveQuality";
import { InternalServerError } from "../errors/AppError";
import { isBookMove } from "../../infrastructure/chess/openingBook";

export class AnalyzeGameUseCase {
  constructor(
    private gameRepository: IGameRepository,
    private analysisRepository: IAnalysisRepository,
    private statisticsRepository: IStatisticsRepository
  ) {}

  async execute(
    userId: string | null,
    pgnText: string,
    options?: { engineSource?: "offline" | "online"; evaluations?: unknown }
  ): Promise<GameWithMoves> {
    const parsed = parsePgn(pgnText);
    const depth = Math.max(10, parseInt(process.env.STOCKFISH_DEPTH || "14", 10) || 14);
    const verificationDepth = Math.min(18, depth + 4);

    const game = await this.gameRepository.createWithMoves(
      {
        userId: userId ?? undefined,
        event: parsed.event,
        site: parsed.site,
        date: parsed.date,
        white: parsed.white,
        black: parsed.black,
        whiteElo: parsed.whiteElo,
        blackElo: parsed.blackElo,
        result: parsed.result,
        engineSource: options?.engineSource || "offline",
        pgnText: parsed.pgnText,
      },
      parsed.moves.map((m) => ({
        moveNumber: m.moveNumber,
        ply: m.ply,
        notation: m.notation,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        color: m.color,
      }))
    );

    const saved = await this.gameRepository.findById(game.id);
    if (!saved || !saved.moves.length) {
      throw new InternalServerError("Không thể lưu ván đấu");
    }

    const fallback = options?.engineSource === "online" ? new CloudStockfishEngine() : new OpeningCloudEngine();
    // Positions the player's browser already searched are used as they are; only the rest
    // (and positions where the browser gave nothing usable) touch the server's engine.
    const precomputed = sanitizeEvaluations(options?.evaluations);
    const engine = precomputed.size ? new PrecomputedEngine(precomputed, fallback) : fallback;
    const whiteCpls: number[] = [];
    const blackCpls: number[] = [];
    const whiteMoveAccuracies: number[] = [];
    const blackMoveAccuracies: number[] = [];
    const counts = emptyQualityCounts();
    // White's win% at the start and after every ply, for game accuracy.
    const whiteWinPercents: number[] = [];
    let startColor: "w" | "b" = "w";
    const analysisRows: Array<{
      moveId: string;
      evalType: string;
      evalScore: number;
      bestMove: string;
      bestMoveUci?: string;
      depth: number;
      moveQuality: string;
      suggestionMove?: string;
      evalBeforeType?: string;
      evalBeforeScore?: number;
      bestLineUci?: string;
      punishmentLineUci?: string;
      classificationReason?: string;
      winChanceBefore?: number;
      winChanceAfter?: number;
    }> = [];

    try {
      await engine.start();

      const moves = [...saved.moves].sort((a, b) => a.ply - b.ply);
      const parsedByPly = new Map(parsed.moves.map((m) => [m.ply, m]));
      const gameSan = moves.map((item) => item.notation);
      // The opening book only applies to games from the normal start position.
      const standardStart = (moves[0]?.fenBefore || "").startsWith("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w");

      // The position after move N is the position before move N+1, so each
      // position is searched once (MultiPV 3) and reused: about half the engine
      // time of searching every "before" and "after" position separately.
      const cache = new Map<string, EvaluationResult>();
      const evaluatePosition = async (fen: string) => {
        const hit = cache.get(fen);
        if (hit) return hit;
        // MultiPV 2: classification only needs the best and the second-best line.
        const result = await engine.evaluate(fen, depth, 2);
        if (cache.size > 4) cache.delete(cache.keys().next().value as string);
        cache.set(fen, result);
        return result;
      };

      for (const move of moves) {
        const parsedMove = parsedByPly.get(move.ply);
        const color = (move.color === "b" ? "b" : "w") as "w" | "b";
        const sideBefore = sideToMoveFromFen(move.fenBefore);

        let beforeEval = await evaluatePosition(move.fenBefore);
        let whiteBefore = toWhiteCentipawns(beforeEval.score, sideBefore);

        const afterEval = await evaluatePosition(move.fenAfter);
        const sideAfter = sideToMoveFromFen(move.fenAfter);
        const whiteAfter = toWhiteCentipawns(afterEval.score, sideAfter);

        const playedUci = (parsedMove?.uci || "").toLowerCase();
        const firstPassBestUci = (beforeEval.bestMoveUci || "").toLowerCase();
        // Horizon-effect: nếu Stockfish đã chọn nước này là best, nhưng sau nước đó
        // FEN cho thấy đối phương có mate (score.value < 0 tức bên đang đi bị chiếu hết)
        const createsForcedMateForOpponentEarly = afterEval.score.type === "mate" && afterEval.score.value < 0;
        const mateContradiction = createsForcedMateForOpponentEarly &&
          firstPassBestUci === playedUci && beforeEval.score.type !== "mate";
        if (mateContradiction) {
          // Horizon-effect guard: a move cannot remain "Best" when a deeper look
          // immediately reveals that it allows a forced mate.
          beforeEval = await engine.evaluate(move.fenBefore, Math.min(26, verificationDepth + 2), 5);
          whiteBefore = toWhiteCentipawns(beforeEval.score, sideBefore);
        }
        const bestUci = (beforeEval.bestMoveUci || "").toLowerCase();

        // Exact Win% calculation according to Win% = 1 / (1 + 10^(-Eval/4)) * 100%
        const chanceBefore = playerWinPercent(whiteBefore, color);
        const chanceAfter = playerWinPercent(whiteAfter, color);
        if (whiteWinPercents.length === 0) {
          startColor = color;
          whiteWinPercents.push(whiteWinPercent(whiteBefore));
        }
        whiteWinPercents.push(whiteWinPercent(whiteAfter));
        const winPercentLoss = Math.max(0, chanceBefore - chanceAfter);

        const createsForcedMateForOpponent = afterEval.score.type === "mate" && afterEval.score.value < 0;
        const isExactBest = Boolean(bestUci) && playedUci === bestUci && !createsForcedMateForOpponent;
        // other sites: "Best" is the engine's top move. A different move with the
        // same evaluation (≤ 0.2% expected points, i.e. search noise) counts too.
        const isBestMove = isExactBest || (winPercentLoss <= 0.2 && !createsForcedMateForOpponent);
        const isNearBest = isExactBest || (winPercentLoss <= 1.0 && !createsForcedMateForOpponent);

        const secondLineScore = beforeEval.lines[1]?.score;
        const secondLineWhiteCp = secondLineScore ? toWhiteCentipawns(secondLineScore, sideBefore) : null;
        const secondLineWinChance = secondLineWhiteCp != null ? playerWinPercent(secondLineWhiteCp, color) : null;
        // "Great": the only good move — the engine's second choice loses ≥ 10% expected points
        // (an Inaccuracy or worse) and the position was not already decided.
        const isOnlyMove = isExactBest && !isObviousMove(move.fenBefore, playedUci, color, parsedByPly.get(move.ply - 1)) &&
          secondLineWinChance != null &&
          chanceBefore - secondLineWinChance >= 10.0 && chanceBefore > 15.0 && chanceBefore <= 90.0 &&
          secondLineWinChance < 85.0;

        const isBook = standardStart && isBookMove(gameSan, move.ply) && winPercentLoss <= 2.0;

        const cpl = isExactBest ? 0 : centipawnLoss(whiteBefore, whiteAfter, color);
        const perMoveAccuracy = moveAccuracy(whiteBefore, whiteAfter, color);
        if (color === "w") {
          whiteCpls.push(cpl);
          whiteMoveAccuracies.push(perMoveAccuracy);
        } else {
          blackCpls.push(cpl);
          blackMoveAccuracies.push(perMoveAccuracy);
        }

        // other sites: Brilliant needs a real piece sacrifice made by this move
        // (not a pawn, not a trade, not a temporary exchange deep in the line).
        const sacrificeCandidate = Boolean(parsedMove && isNearBest &&
          isSacrificialMove(move.fenBefore, move.fenAfter, playedUci, color));
        let isBrilliant = false;
        let verifiedBefore = beforeEval;
        if (sacrificeCandidate) {
          verifiedBefore = await engine.evaluate(move.fenBefore, verificationDepth, 2);
          const verifiedBest = verifiedBefore.bestMoveUci.toLowerCase() === playedUci;
          const verifiedAfter = await engine.evaluate(move.fenAfter, verificationDepth, 1);
          const verifiedChanceAfter = playerWinPercent(toWhiteCentipawns(verifiedAfter.score, sideAfter), color);
          const beforeNotAlreadyWon = chanceBefore < 88.0;
          const verifiedWinLoss = Math.max(0, chanceBefore - verifiedChanceAfter);
          const fairExchange = detectsFairExchange(move.fenBefore, playedUci, verifiedAfter.pv, color);
          const sacrificeNotLosing = verifiedChanceAfter >= 40.0 && verifiedWinLoss <= 2.5;
          // other sites definition: a good piece sacrifice that is the best move, is not
          // just a trade, and leaves you fine — no extra material-gain requirement.
          isBrilliant = !isBook && verifiedBest && sacrificeNotLosing && beforeNotAlreadyWon && !fairExchange;
        }

        const opponentHasMate = createsForcedMateForOpponent;
        const outcomeCollapsed = opponentHasMate || (chanceBefore >= 55.0 && chanceAfter <= 25.0);
        const missedForcedMate = beforeEval.score.type === "mate" && beforeEval.score.value > 0 &&
          !(afterEval.score.type === "mate" && afterEval.score.value < 0);
        const missedWinningChance = !isBestMove && chanceBefore >= 68.0 && chanceAfter >= 32.0 &&
          winPercentLoss >= 10.0 && !outcomeCollapsed;
        const isMiss = missedForcedMate || missedWinningChance;

        const quality = classifyMoveQuality({
          winPercentLoss,
          isBook,
          isBrilliant,
          isOnlyMove,
          isBestMove,
          isMiss,
        });
        const classificationReason = buildClassificationReason({
          quality,
          winPercentLoss,
          opponentHasMate,
        });
        incrementQuality(counts, quality);

        // Eval after the move (white POV) — used for eval bar as usual
        const display = formatEvalDisplay(whiteAfter);
        const beforeDisplay = formatEvalDisplay(whiteBefore);
        const bestMoveSan = uciToSan(move.fenBefore, beforeEval.bestMoveUci);
        const suggestion =
          !isBestMove && bestMoveSan && bestMoveSan !== move.notation ? bestMoveSan : undefined;

        analysisRows.push({
          moveId: move.id,
          evalType: display.evalType,
          evalScore: display.evalScore,
          bestMove: bestMoveSan || beforeEval.bestMoveUci || "",
          bestMoveUci: beforeEval.bestMoveUci || undefined,
          depth: verifiedBefore.depth || beforeEval.depth || depth,
          moveQuality: quality,
          suggestionMove: suggestion,
          evalBeforeType: beforeDisplay.evalType,
          evalBeforeScore: beforeDisplay.evalScore,
          bestLineUci: verifiedBefore.pv.length ? JSON.stringify(verifiedBefore.pv.slice(0, 16)) : undefined,
          punishmentLineUci: afterEval.pv.length ? JSON.stringify(afterEval.pv.slice(0, 12)) : undefined,
          classificationReason,
          winChanceBefore: Math.round(chanceBefore * 10) / 10,
          winChanceAfter: Math.round(chanceAfter * 10) / 10,
        });
      }
    } catch (err) {
      console.error("Stockfish analysis failed:", err);
      throw new InternalServerError(
        "Phân tích Stockfish thất bại. Vui lòng thử lại với PGN ngắn hơn hoặc kiểm tra engine."
      );
    } finally {
      await engine.quit();
    }

    if (analysisRows.length > 0) {
      await this.analysisRepository.createMany(analysisRows);
    }

    const allCpls = [...whiteCpls, ...blackCpls];
    const allMoveAccuracies = [...whiteMoveAccuracies, ...blackMoveAccuracies];
    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0;

    const sideAccuracy = gameAccuracy(whiteWinPercents, startColor);
    const whiteAccuracy = sideAccuracy.white ?? averageAccuracy(whiteMoveAccuracies);
    const blackAccuracy = sideAccuracy.black ?? averageAccuracy(blackMoveAccuracies);
    const accuracy = whiteMoveAccuracies.length && blackMoveAccuracies.length
      ? Math.round(((whiteAccuracy + blackAccuracy) / 2) * 10) / 10
      : averageAccuracy(allMoveAccuracies);

    await this.statisticsRepository.create({
      gameId: saved.id,
      totalMoves: saved.moves.length,
      blunderCount: counts.blunderCount,
      mistakeCount: counts.mistakeCount,
      inaccuracyCount: counts.inaccuracyCount,
      bestCount: counts.bestCount,
      excellentCount: counts.excellentCount,
      goodCount: counts.goodCount,
      bookCount: counts.bookCount,
      accuracy,
      whiteAccuracy,
      blackAccuracy,
      avgCentipawnLoss: avg(allCpls),
      whiteAvgCentipawnLoss: avg(whiteCpls),
      blackAvgCentipawnLoss: avg(blackCpls),
    });

    const full = await this.gameRepository.findById(saved.id);
    if (!full) {
      throw new InternalServerError("Không thể tải kết quả phân tích");
    }
    return full;
  }
}

function isSacrificialMove(
  fenBefore: string,
  fenAfter: string,
  playedUci: string,
  color: "w" | "b"
): boolean {
  if (playedUci.length < 4) return false;
  try {
    const { Chess } = require("chess.js") as typeof import("chess.js");
    const before = new Chess(fenBefore);
    const chess = new Chess(fenAfter);
    const from = playedUci.slice(0, 2) as import("chess.js").Square;
    const target = playedUci.slice(2, 4) as import("chess.js").Square;
    const moved = before.get(from);
    const piece = chess.get(target);
    if (!moved || !piece || piece.color !== color || moved.type === "k") return false;
    const capturedValue = MATERIAL_VALUE[before.get(target)?.type || ""] || 0;

    // 1) The moved piece itself is given away (and it was not just a trade).
    if (moved.type !== "p" && capturedValue < MATERIAL_VALUE[moved.type] && isHanging(chess, target, color)) return true;

    // 2) The move leaves another piece (knight or more) newly en prise,
    //    e.g. Légal's mate: Nxe5 lets the queen be taken.
    for (const row of chess.board()) {
      for (const piece of row) {
        if (!piece || piece.color !== color || piece.square === target) continue;
        if (piece.type === "p" || piece.type === "k") continue;
        if (MATERIAL_VALUE[piece.type] <= capturedValue) continue;
        if (isHanging(chess, piece.square, color) && !isHanging(before, piece.square, color)) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Moves anyone would find, which other sites does not call "Great" even when
 * they are the only good move: the only legal move, saving a piece that is
 * under attack, recapturing on the square just captured on, or taking a piece
 * that is simply free (undefended, or worth more than the capturing piece).
 */
function isObviousMove(
  fenBefore: string,
  playedUci: string,
  color: "w" | "b",
  previous?: { uci?: string; notation?: string }
): boolean {
  try {
    const { Chess } = require("chess.js") as typeof import("chess.js");
    const chess = new Chess(fenBefore);
    if (chess.moves().length === 1) return true;
    const from = playedUci.slice(0, 2) as import("chess.js").Square;
    if (isHanging(chess, from, color)) return true;
    const to = playedUci.slice(2, 4);
    if (previous?.notation?.includes("x") && previous.uci?.slice(2, 4) === to) return true;
    const victim = chess.get(to as import("chess.js").Square);
    const mover = chess.get(from);
    if (victim && mover && victim.color !== color) {
      const opponent = color === "w" ? "b" : "w";
      const defended = chess.attackers(to as import("chess.js").Square, opponent).length > 0;
      if (!defended || (MATERIAL_VALUE[victim.type] ?? 0) > (MATERIAL_VALUE[mover.type] ?? 0)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** A piece of `color` on `square` can be won: attacked by a cheaper piece, or attacked and undefended. */
function isHanging(chess: import("chess.js").Chess, square: import("chess.js").Square, color: "w" | "b"): boolean {
  const piece = chess.get(square);
  if (!piece || piece.color !== color) return false;
  const opponent = color === "w" ? "b" : "w";
  const attackers = chess.attackers(square, opponent);
  if (!attackers.length) return false;
  const cheapest = Math.min(...attackers.map((sq) => MATERIAL_VALUE[chess.get(sq)?.type || ""] ?? 0));
  return cheapest < MATERIAL_VALUE[piece.type] || chess.attackers(square, color).length === 0;
}

function lineExpectation(
  wdl: EngineWdl | undefined,
  sideToMove: "w" | "b",
  color: "w" | "b"
): number | null {
  if (!wdl) return null;
  const sideExpectation = (wdl.win + wdl.draw * 0.5) / 1000;
  return sideToMove === color ? sideExpectation : 1 - sideExpectation;
}

function expectationForColor(
  wdl: EngineWdl | undefined,
  sideToMove: "w" | "b",
  color: "w" | "b",
  whiteCp: number
): number {
  const fromWdl = lineExpectation(wdl, sideToMove, color);
  if (fromWdl != null) return fromWdl;
  const whiteChance = 1 / (1 + Math.exp(-whiteCp / 220));
  return color === "w" ? whiteChance : 1 - whiteChance;
}

const MATERIAL_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function materialBalance(chess: import("chess.js").Chess, color: "w" | "b"): number {
  let own = 0;
  let opponent = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece) continue;
      if (piece.color === color) own += MATERIAL_VALUE[piece.type] || 0;
      else opponent += MATERIAL_VALUE[piece.type] || 0;
    }
  }
  return own - opponent;
}

function detectsFairExchange(
  fenBefore: string,
  playedUci: string,
  opponentPv: string[],
  color: "w" | "b"
): boolean {
  if (playedUci.length < 4 || !opponentPv[0]) return false;
  try {
    const { Chess } = require("chess.js") as typeof import("chess.js");
    const chess = new Chess(fenBefore);
    const from = playedUci.slice(0, 2) as import("chess.js").Square;
    const to = playedUci.slice(2, 4) as import("chess.js").Square;
    const moving = chess.get(from);
    const played = chess.move({ from, to, promotion: playedUci[4] });
    if (!moving || !played?.captured) return false;

    const replyUci = opponentPv[0];
    const reply = chess.move({
      from: replyUci.slice(0, 2) as import("chess.js").Square,
      to: replyUci.slice(2, 4) as import("chess.js").Square,
      promotion: replyUci[4],
    });
    if (!reply || reply.color === color || reply.to !== to || !reply.captured) return false;

    const gained = MATERIAL_VALUE[played.captured] || 0;
    const surrendered = MATERIAL_VALUE[moving.type] || 0;
    return gained >= surrendered - 0.5;
  } catch {
    return false;
  }
}

function buildClassificationReason(options: {
  quality: string;
  winPercentLoss: number;
  opponentHasMate: boolean;
}): string {
  const lost = Math.round(options.winPercentLoss * 10) / 10;
  return buildCleanClassificationReason(options.quality, lost, options.opponentHasMate);
  /* Legacy text below is intentionally unreachable and kept temporarily so old
     migrations remain easy to compare. New records always use UTF-8 text above. */
  switch (options.quality) {
    case "Book":
      return "Nước đi nằm trong thư viện khai cuộc chuẩn.";
    case "Brilliant":
      return "Nước đi THIÊN TÀI có đòn thí quân xuất sắc: Stockfish kiểm chứng biến chính vẫn duy trì hoặc gia tăng thế trận.";
    case "Great":
      return "Nước đi TUYỆT VỜI duy nhất trên bàn cờ giữ vững lợi thế hoặc cứu vãn ván đấu (các nước đi khác đều bị sụt giảm nặng).";
    case "Best":
      return "Lựa chọn TỐT NHẤT theo Stockfish (biến động Win% ≈ 0).";
    case "Excellent":
      return `Nước đi XUẤT SẮC, an toàn và duy trì thế trận tốt (Win% sụt giảm ${lost}% < 2.5%).`;
    case "Good":
      return `Nước đi TỐT, đảm bảo cấu trúc vị thế (Win% sụt giảm ${lost}% < 5.0%).`;
    case "Miss":
      return `Bá»Ž Lá»  CÆ  Há»˜I: nÆ°á»›c Ä‘i bá» qua má»™t biáº¿n cÆ°á»¡ng bá»©c hoáº·c lá»£i tháº¿ lá»›n mÃ  Stockfish tÃ¬m tháº¥y; Win% giáº£m ${lost}%.`;
    case "Inaccuracy":
      return `Nước đi THIẾU CHÍNH XÁC: sụt giảm ${lost}% Win% (từ 5% - 10%). Mất nhẹ lợi thế hoặc bỏ lỡ cơ hội ép sân.`;
    case "Mistake":
      return `SAI LẦM: sụt giảm ${lost}% Win% (từ 10% - 20%). Mất lợi thế rõ rệt hoặc trao lại thế chủ động cho đối thủ.`;
    case "Blunder":
      return options.opponentHasMate
        ? "SAI LẦM NGHIÊM TRỌNG: Cho phép đối thủ có chuỗi nước chiếu hết bắt buộc."
        : `SAI LẦM NGHIÊM TRỌNG: Sụt giảm ${lost}% Win% (> 20%). Treo quân vô cớ hoặc làm biến chuyển hoàn toàn cục diện.`;
    default:
      return `Duy trì vị thế tương đương với Stockfish (sụt giảm Win% ${lost}%).`;
  }
}

function buildCleanClassificationReason(quality: string, lost: number, opponentHasMate: boolean): string {
  switch (quality) {
    case "Book": return "Nước đi nằm trong thư viện khai cuộc chuẩn.";
    case "Brilliant": return "Nước đi THIÊN TÀI có đòn thí quân xuất sắc; Stockfish xác nhận biến chính vẫn duy trì hoặc gia tăng lợi thế.";
    case "Great": return "Nước đi TUYỆT VỜI giữ vững lợi thế hoặc cứu vãn ván đấu; các lựa chọn khác làm thế trận giảm mạnh.";
    case "Best": return "Lựa chọn TỐT NHẤT theo Stockfish, với mức biến động Win% gần bằng 0.";
    case "Excellent": return `Nước đi XUẤT SẮC, an toàn và duy trì thế trận tốt; Win% chỉ giảm ${lost}%.`;
    case "Good": return `Nước đi TỐT, bảo đảm cấu trúc vị thế; Win% giảm ${lost}%.`;
    case "Miss": return `BỎ LỠ CƠ HỘI: nước đi bỏ qua một biến cưỡng bức hoặc lợi thế lớn mà Stockfish tìm thấy; Win% giảm ${lost}%.`;
    case "Inaccuracy": return `Nước đi THIẾU CHÍNH XÁC: Win% giảm ${lost}%, làm mất nhẹ lợi thế hoặc bỏ qua cơ hội gây sức ép.`;
    case "Mistake": return `SAI LẦM: Win% giảm ${lost}%, làm mất lợi thế rõ rệt hoặc trao lại thế chủ động cho đối thủ.`;
    case "Blunder": return opponentHasMate
      ? "SAI LẦM NGHIÊM TRỌNG: cho phép đối thủ thực hiện chuỗi nước chiếu hết bắt buộc."
      : `SAI LẦM NGHIÊM TRỌNG: Win% giảm ${lost}%; nước đi có thể treo quân vô cớ hoặc làm đảo ngược hoàn toàn cục diện.`;
    default: return `Duy trì vị thế tương đương với lựa chọn của Stockfish; Win% giảm ${lost}%.`;
  }
}

/**
 * Local Stockfish, but positions Lichess already analysed deeply (the opening)
 * come from its cloud in ~0.1 s instead of a full search on our small server.
 * Once a position is unknown the game has left theory, so the cloud is not
 * asked again for the rest of the game.
 */
class OpeningCloudEngine {
  private local = new StockfishEngine();
  private cloudActive = true;

  start() { return this.local.start(); }
  quit() { return this.local.quit(); }

  async evaluate(fen: string, depth: number, multiPv = 1): Promise<EvaluationResult> {
    if (this.cloudActive) {
      const cloud = await fetchCloudEval(fen, multiPv, 1500);
      if (cloud && cloud.depth >= depth && cloud.lines.length >= Math.min(multiPv, 2)) return cloud;
      this.cloudActive = false;
    }
    return this.local.evaluate(fen, depth, multiPv);
  }
}


/**
 * Evaluations searched in the player's browser, keyed by FEN. They only shape that player's
 * own analysis, so they are checked for shape and size, not trusted for strength.
 */
function sanitizeEvaluations(raw: unknown): Map<string, EvaluationResult> {
  const out = new Map<string, EvaluationResult>();
  if (!raw || typeof raw !== "object") return out;
  const uci = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
  const score = (value: unknown) => {
    const s = value as { type?: unknown; value?: unknown } | null;
    if (!s || (s.type !== "cp" && s.type !== "mate") || typeof s.value !== "number" || !Number.isFinite(s.value)) return null;
    return { type: s.type, value: Math.max(-100000, Math.min(100000, Math.round(s.value))) } as EvaluationResult["score"];
  };
  const pv = (value: unknown) => (Array.isArray(value) ? value.filter((m) => typeof m === "string" && uci.test(m)).slice(0, 24) : []);
  for (const [fen, value] of Object.entries(raw as Record<string, unknown>).slice(0, 1200)) {
    if (typeof fen !== "string" || fen.length > 100) continue;
    const v = value as { bestMoveUci?: unknown; depth?: unknown; lines?: unknown } | null;
    if (!v || !Array.isArray(v.lines) || !v.lines.length) continue;
    const lines = (v.lines as unknown[]).slice(0, 3).map((line, index) => {
      const l = line as { score?: unknown; pv?: unknown; depth?: unknown } | null;
      const s = score(l?.score);
      const moves = pv(l?.pv);
      return s && moves.length ? { rank: index + 1, score: s, depth: Number(l?.depth) || 0, pv: moves } : null;
    }).filter((line): line is NonNullable<typeof line> => Boolean(line));
    if (!lines.length) continue;
    const depth = Math.max(1, Math.min(40, Number(v.depth) || lines[0].depth || 1));
    out.set(fen, { bestMoveUci: lines[0].pv[0], score: lines[0].score, depth, pv: lines[0].pv, lines });
  }
  return out;
}

/** Answers from the browser's results; asks the real engine only for what is missing. */
class PrecomputedEngine {
  private started = false;
  constructor(private known: Map<string, EvaluationResult>, private fallback: { start(): Promise<unknown>; quit(): Promise<unknown>; evaluate(fen: string, depth: number, multiPv?: number): Promise<EvaluationResult> }) {}
  async start() { /* the fallback engine starts on first use */ }
  async quit() { if (this.started) await this.fallback.quit(); }
  async evaluate(fen: string, depth: number, multiPv = 1): Promise<EvaluationResult> {
    const hit = this.known.get(fen);
    // The browser searched with MultiPV 2 (one line means there was only one legal move).
    if (hit && (multiPv <= 2 || hit.lines.length >= multiPv)) return hit;
    if (!this.started) { this.started = true; await this.fallback.start(); }
    return this.fallback.evaluate(fen, depth, multiPv);
  }
}
