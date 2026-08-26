import { Router } from "express";
import { gameController } from "../controllers/GameController";
import { authMiddleware } from "../middlewares/authMiddleware";

const router = Router();

router.use(authMiddleware);

router.get("/", (req, res, next) => gameController.getGames(req, res, next));
router.post("/analyze", (req, res, next) => gameController.analyzeGame(req, res, next));
router.post("/analyze-position", (req, res, next) => gameController.analyzePosition(req, res, next));
router.post("/predict-fen", (req, res, next) => gameController.predictFen(req, res, next));
router.get("/recognized-positions/recent", (req, res, next) => gameController.getRecognizedPositions(req, res, next));
router.delete("/recognized-positions/:id", (req, res, next) => gameController.deleteRecognizedPosition(req, res, next));
router.get("/:id", (req, res, next) => gameController.getGameDetails(req, res, next));
router.delete("/:id", (req, res, next) => gameController.deleteGame(req, res, next));

export default router;
