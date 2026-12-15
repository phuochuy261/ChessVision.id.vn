import { Router } from "express";
import { gameController } from "../controllers/GameController";
import { authMiddleware, optionalAuthMiddleware } from "../middlewares/authMiddleware";
import { guestRateLimit } from "../middlewares/guestRateLimit";

const router = Router();

// Guests (no token) may analyse and recognise; only logged-in users get saved history.
router.post("/analyze", optionalAuthMiddleware, guestRateLimit("phân tích PGN", 5, 30 * 60_000), (req, res, next) => gameController.analyzeGame(req, res, next));
router.post("/analyze-position", optionalAuthMiddleware, guestRateLimit("Stockfish", 300, 10 * 60_000), (req, res, next) => gameController.analyzePosition(req, res, next));
router.post("/predict-fen", optionalAuthMiddleware, guestRateLimit("nhận diện ảnh", 10, 10 * 60_000), (req, res, next) => gameController.predictFen(req, res, next));

// History: account only.
router.get("/", authMiddleware, (req, res, next) => gameController.getGames(req, res, next));
router.get("/recognized-positions/recent", authMiddleware, (req, res, next) => gameController.getRecognizedPositions(req, res, next));
router.delete("/recognized-positions/:id", authMiddleware, (req, res, next) => gameController.deleteRecognizedPosition(req, res, next));
router.get("/online/recent", authMiddleware, (req, res, next) => gameController.getOnlineGames(req, res, next));

router.get("/:id", optionalAuthMiddleware, (req, res, next) => gameController.getGameDetails(req, res, next));
router.delete("/:id", authMiddleware, (req, res, next) => gameController.deleteGame(req, res, next));

export default router;
