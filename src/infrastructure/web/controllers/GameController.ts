import { Response, NextFunction } from "express";
import { PrismaGameRepository } from "../../database/repositories/PrismaGameRepository";
import { PrismaAnalysisRepository } from "../../database/repositories/PrismaAnalysisRepository";
import { PrismaStatisticsRepository } from "../../database/repositories/PrismaStatisticsRepository";
import { GetGamesUseCase } from "../../../domain/use-cases/GetGamesUseCase";
import { GetGameDetailsUseCase } from "../../../domain/use-cases/GetGameDetailsUseCase";
import { DeleteGameUseCase } from "../../../domain/use-cases/DeleteGameUseCase";
import { AnalyzeGameUseCase } from "../../../domain/use-cases/AnalyzeGameUseCase";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { BadRequestError, UnauthorizedError } from "../../../domain/errors/AppError";
import { StockfishEngine, uciToSan } from "../../chess/stockfishEngine";
import { Chess } from "chess.js";
import { prisma } from "../../database/prisma";
import { recognitionWorker, RecognitionError } from "../../recognition/recognitionWorker";

const gameRepository = new PrismaGameRepository();
const analysisRepository = new PrismaAnalysisRepository();
const statisticsRepository = new PrismaStatisticsRepository();

const getGamesUseCase = new GetGamesUseCase(gameRepository);
const getGameDetailsUseCase = new GetGameDetailsUseCase(gameRepository);
const deleteGameUseCase = new DeleteGameUseCase(gameRepository);
const analyzeGameUseCase = new AnalyzeGameUseCase(
  gameRepository,
  analysisRepository,
  statisticsRepository
);

function requireUserId(req: AuthenticatedRequest): string {
  if (!req.user?.id) {
    throw new UnauthorizedError();
  }
  return req.user.id;
}

const GUEST_GAME_TTL_MS = 24 * 60 * 60 * 1000;
let lastGuestCleanup = 0;

/** Guest analyses are stored without an owner so the analysis page can open them; drop them after a day. */
async function cleanupExpiredGuestGames(): Promise<void> {
  if (Date.now() - lastGuestCleanup < 60 * 60 * 1000) return;
  lastGuestCleanup = Date.now();
  try {
    await prisma.game.deleteMany({ where: { userId: null, createdAt: { lt: new Date(Date.now() - GUEST_GAME_TTL_MS) } } });
  } catch (err) {
    console.error("Guest game cleanup failed:", err);
  }
}

export class GameController {
  async getOnlineGames(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = requireUserId(req);
      const games = await prisma.onlineGame.findMany({
        where: { OR: [{ whiteUserId: userId }, { blackUserId: userId }] },
        orderBy: { createdAt: "desc" },
        take: 20,
      });
      res.status(200).json({ status: "success", data: { games } });
    } catch (err) {
      next(err);
    }
  }

  async getRecognizedPositions(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = requireUserId(req);
      const positions = await prisma.recognizedPosition.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 12,
      });
      res.status(200).json({ status: "success", data: { positions } });
    } catch (err) {
      next(err);
    }
  }

  async deleteRecognizedPosition(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = requireUserId(req);
      const id = String(req.params.id);
      const deleted = await prisma.recognizedPosition.deleteMany({ where: { id, userId } });
      if (!deleted.count) throw new BadRequestError("Không tìm thấy thế cờ cần xóa");
      res.status(200).json({ status: "success" });
    } catch (err) {
      next(err);
    }
  }

  async getGames(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = requireUserId(req);
      const search = req.query.search as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;

      const { games, total } = await getGamesUseCase.execute(userId, {
        search,
        limit,
        offset,
      });

      res.status(200).json({
        status: "success",
        results: games.length,
        total,
        data: { games },
      });
    } catch (err) {
      next(err);
    }
  }

  async getGameDetails(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const game = await getGameDetailsUseCase.execute(id, req.user?.id);

      res.status(200).json({
        status: "success",
        data: { game },
      });
    } catch (err) {
      next(err);
    }
  }

  async deleteGame(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = requireUserId(req);
      const id = String(req.params.id);
      await deleteGameUseCase.execute(id, userId);

      res.status(200).json({
        status: "success",
        message: "Đã xóa ván đấu thành công",
      });
    } catch (err) {
      next(err);
    }
  }

  async analyzeGame(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id ?? null;
      const pgn = (req.body?.pgn as string) || "";
      if (!pgn.trim()) {
        throw new BadRequestError("Vui lòng cung cấp nội dung PGN");
      }

      const engineSource = req.body?.engineSource as 'offline' | 'online' | undefined;
      if (!userId) await cleanupExpiredGuestGames();
      const game = await analyzeGameUseCase.execute(userId, pgn, { engineSource });

      res.status(201).json({
        status: "success",
        message: "Phân tích ván đấu hoàn tất",
        data: { game },
      });
    } catch (err) {
      next(err);
    }
  }

  async analyzePosition(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const fen = String(req.body?.fen || "").trim();
      if (!fen || fen.split(" ").length < 4) throw new BadRequestError("FEN không hợp lệ");
      const depth = Math.max(6, Math.min(22, Number(req.body?.depth) || 14));
      const skillLevel = Math.max(0, Math.min(20, Number(req.body?.skillLevel) || 20));
      const noise = Math.max(0, Math.min(1, Number(req.body?.noise) || 0));
      const engine = new StockfishEngine();
      try {
        const result = await engine.evaluate(fen, depth, 3, skillLevel);
        let selectedMoveUci = result.bestMoveUci;
        if (noise > 0 && Math.random() < noise) {
          const chess = new Chess(fen);
          const legalMoves = chess.moves({ verbose: true });
          if (legalMoves.length > 0) {
            const randomMove = legalMoves[Math.floor(Math.random() * legalMoves.length)];
            selectedMoveUci = `${randomMove.from}${randomMove.to}${randomMove.promotion || ""}`;
          }
        }
        res.status(200).json({
          status: "success",
          data: {
            bestMoveUci: selectedMoveUci,
            bestMove: uciToSan(fen, selectedMoveUci),
            engineBestMoveUci: result.bestMoveUci,
            depth: result.depth,
            score: result.score,
            wdl: result.wdl,
            lines: result.lines.map((line) => ({
              ...line,
              bestMove: uciToSan(fen, line.pv[0] || ""),
            })),
          },
        });
      } finally {
        await engine.quit();
      }
    } catch (err) {
      next(err);
    }
  }

  async predictFen(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const imageBase64 = String(req.body?.imageBase64 || "").trim();
      const orientation = String(req.body?.orientation || "auto").trim().toLowerCase();
      if (!imageBase64) {
        throw new BadRequestError("Vui lòng cung cấp dữ liệu hình ảnh (imageBase64)");
      }

      if (orientation !== "white" && orientation !== "black" && orientation !== "auto") {
        throw new BadRequestError("orientation must be 'white', 'black', or 'auto'");
      }

      let result: Record<string, any>;
      try {
        result = await recognitionWorker.recognize(imageBase64, orientation);
      } catch (err) {
        if (err instanceof RecognitionError && err.kind === "recognition") {
          throw new BadRequestError(`Nhận diện thất bại: ${err.message}`);
        }
        throw new BadRequestError(`Không thể nhận diện hình ảnh: ${err instanceof Error ? err.message : "Lỗi mô hình nhận diện"}`);
      }
      if (!result?.fen) {
        throw new BadRequestError("Kết quả nhận diện không đúng định dạng");
      }

      // Only accounts keep a history of recognised positions.
      const recognizedPosition = userId
        ? await prisma.recognizedPosition.create({ data: { userId, fen: String(result.fen) } })
        : null;
      res.status(200).json({
        status: "success",
        message: "Nhận diện vị trí bàn cờ từ ảnh thành công",
        data: {
          fen: result.fen,
          recognizedPosition,
          debug: {
            orientationInput: result.orientation_input,
            orientation: result.orientation,
            orientationScores: result.orientation_scores,
            orientationConfidence: result.orientation_confidence,
            orientationAmbiguous: result.orientation_ambiguous,
            rawPredictionGrid: result.raw_prediction_grid,
            normalizedGrid: result.normalized_grid,
            finalFen: result.fen,
            boardDetectionConfidence: result.board_detection_confidence,
            predictions: result.predictions,
            warnings: result.warnings,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
}

export const gameController = new GameController();
