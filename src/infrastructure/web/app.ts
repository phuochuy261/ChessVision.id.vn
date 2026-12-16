import helmet from "helmet";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import dotenv from "dotenv";
import { errorHandler } from "./middlewares/errorHandler";
import { NotFoundError } from "../../domain/errors/AppError";
import gameRoutes from "./routes/gameRoutes";
import authRoutes from "./routes/authRoutes";
import userRoutes from "./routes/userRoutes";
import puzzleRoutes from "./routes/puzzleRoutes";
import { statsRoutes } from "../realtime/stats";

dotenv.config();

export function getAllowedOrigins(): string[] {
  return (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

const app = express();
// Render (and most hosts) sit behind one proxy: needed for the real client IP in rate limits.
app.set("trust proxy", 1);
app.disable("x-powered-by");
// Security headers (nosniff, no framing, HSTS, strict CSP for this JSON-only API).
// CORP is relaxed because the website on another domain loads responses from here.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

app.use(
  cors({
    origin: (origin, callback) => {
      const allowedOrigins = getAllowedOrigins();
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Origin is not allowed by CORS"));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRoutes);
app.use("/api/games", gameRoutes);
app.use("/api/users", userRoutes);
app.use("/api/puzzles", puzzleRoutes);
app.use("/api/stats", statsRoutes);

app.get("/health", (req: Request, res: Response) => {
  res.status(200).json({
    status: "success",
    message: "Hệ thống phân tích cờ vua hoạt động tốt!",
    timestamp: new Date().toISOString(),
  });
});

app.use((req: Request, res: Response, next: NextFunction) => {
  next(new NotFoundError(`Không tìm thấy đường dẫn ${req.originalUrl} trên server`));
});

app.use(errorHandler);

export default app;
