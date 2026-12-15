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
import { CloudStockfishEngine } from "../../infrastructure/chess/cloudStockfishEngine";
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
    options?: { engineSource?: "offline" | "online" }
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

    const engine = options?.engineSource === "online" ? new CloudStockfishEngine() : new StockfishEngine();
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

      // The position after move N is the position before move N+1, so each
      // position is searched once (MultiPV 3) and reused: about half the engine
      // time of searching every "before" and "after" position separately.
      const cache = new Map<string, EvaluationResult>();
      const evaluatePosition = async (fen: string) => {
        const hit = cache.get(fen);
        if (hit) return hit;
        const result = await engine.evaluate(fen, depth, 3);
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
        // Chess.com: "Best" is the engine's top move. A different move with the
        // same evaluation (≤ 0.2% expected points, i.e. search noise) counts too.
        const isBestMove = isExactBest || (winPercentLoss <= 0.2 && !createsForcedMateForOpponent);
        const isNearBest = isExactBest || (winPercentLoss <= 1.0 && !createsForcedMateForOpponent);

        const secondLineScore = beforeEval.lines[1]?.score;
        const secondLineWhiteCp = secondLineScore ? toWhiteCentipawns(secondLineScore, sideBefore) : null;
        const secondLineWinChance = secondLineWhiteCp != null ? playerWinPercent(secondLineWhiteCp, color) : null;
        // "Great": the only good move — the engine's second choice loses ≥ 10% expected points
        // (an Inaccuracy or worse) and the position was not already decided.
        const isOnlyMove = isExactBest && secondLineWinChance != null &&
          chanceBefore - secondLineWinChance >= 10.0 && chanceBefore > 15.0 && secondLineWinChance < 85.0;

        const isBook = isBookMove(gameSan, move.ply) && winPercentLoss <= 2.0;

        const cpl = isExactBest ? 0 : centipawnLoss(whiteBefore, whiteAfter, color);
        const perMoveAccuracy = moveAccuracy(whiteBefore, whiteAfter, color);
        if (color === "w") {
          whiteCpls.push(cpl);
          whiteMoveAccuracies.push(perMoveAccuracy);
        } else {
          blackCpls.push(cpl);
          blackMoveAccuracies.push(perMoveAccuracy);
        }

        const sacrificeCandidate = Boolean(parsedMove && isNearBest && (
          isSacrificialMove(move.fenBefore, move.fenAfter, playedUci, color) ||
          hasSacrificeInPv(move.fenBefore, beforeEval.pv, playedUci, color)
        ));
        let isBrilliant = false;
        let verifiedBefore = beforeEval;
        if (sacrificeCandidate) {
          verifiedBefore = await engine.evaluate(move.fenBefore, verificationDepth, 2);
          const verifiedBest = verifiedBefore.bestMoveUci.toLowerCase() === playedUci;
          const verifiedAfter = await engine.evaluate(move.fenAfter, verificationDepth, 1);
          const verifiedChanceAfter = playerWinPercent(toWhiteCentipawns(verifiedAfter.score, sideAfter), color);
          const beforeNotAlreadyWon = chanceBefore < 88.0;
          const verifiedWinLoss = Math.max(0, chanceBefore - verifiedChanceAfter);
          const tacticalCompensation = materialGainAlongPv(move.fenBefore, verifiedBefore.pv, color) >= 2;
          const fairExchange = detectsFairExchange(move.fenBefore, playedUci, verifiedAfter.pv, color);
          const sacrificeNotLosing = verifiedChanceAfter >= 40.0 && verifiedWinLoss <= 2.5;
          isBrilliant = !isBook && verifiedBest && sacrificeNotLosing && beforeNotAlreadyWon && !fairExchange && tacticalCompensation;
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

        // Eval after the move (white POV) — used for eval bar like Chess.com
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
    const opponent = color === "w" ? "b" : "w";
    const isHanging = chess.isAttacked(target, opponent);
    const isExchangeSacrifice = moved.type === "r" || moved.type === "q" || moved.type === "b" || moved.type === "n";
    // Chess.com's public definition focuses on a good piece/exchange sacrifice;
    // ordinary opening pawn gambits are therefore not Brilliant by themselves.
    return isHanging && isExchangeSacrifice;
  } catch {
    return false;
  }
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

function materialGainAlongPv(fen: string, pv: string[], color: "w" | "b"): number {
  try {
    const { Chess } = require("chess.js") as typeof import("chess.js");
    const chess = new Chess(fen);
    const initial = materialBalance(chess, color);
    let bestGain = 0;
    for (const uci of pv.slice(0, 12)) {
      const move = chess.move({
        from: uci.slice(0, 2) as import("chess.js").Square,
        to: uci.slice(2, 4) as import("chess.js").Square,
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) break;
      bestGain = Math.max(bestGain, materialBalance(chess, color) - initial);
    }
    return bestGain;
  } catch {
    return 0;
  }
}

function hasSacrificeInPv(fen: string, pv: string[], playedUci: string, color: "w" | "b"): boolean {
  try {
    if (!pv[0] || pv[0].toLowerCase() !== playedUci) return false;
    const { Chess } = require("chess.js") as typeof import("chess.js");
    const chess = new Chess(fen);
    const initial = materialBalance(chess, color);
    for (const uci of pv.slice(0, 8)) {
      const from = uci.slice(0, 2) as import("chess.js").Square;
      const to = uci.slice(2, 4) as import("chess.js").Square;
      const moving = chess.get(from);
      const move = chess.move({ from, to, promotion: uci.length > 4 ? uci[4] : undefined });
      if (!move) break;
      if (moving?.color === color && moving.type !== "p" && moving.type !== "k" && uci === pv[0]) {
        const opponent = color === "w" ? "b" : "w";
        if (chess.isAttacked(to, opponent)) return true;
      }
      if (materialBalance(chess, color) <= initial - 2) return true;
    }
    return false;
  } catch {
    return false;
  }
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
