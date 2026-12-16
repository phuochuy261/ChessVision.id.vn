import { Router } from "express";
import { authController } from "../controllers/AuthController";
import { authMiddleware } from "../middlewares/authMiddleware";

const router = Router();

router.post("/register", (req, res, next) => authController.register(req, res, next));
router.post("/login", (req, res, next) => authController.login(req, res, next));
router.post("/forgot-password", (req, res, next) => authController.forgotPassword(req, res, next));
router.post("/reset-password", (req, res, next) => authController.resetPassword(req, res, next));
router.get("/me", authMiddleware, (req, res, next) => authController.me(req, res, next));
router.patch("/username", authMiddleware, (req, res, next) => authController.updateUsername(req, res, next));
router.patch("/profile", authMiddleware, (req, res, next) => authController.updateProfile(req, res, next));
router.post("/change-password", authMiddleware, (req, res, next) => authController.changePassword(req, res, next));

export default router;
