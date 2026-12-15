import { Response, NextFunction } from "express";
import { AppError } from "../../../domain/errors/AppError";
import { AuthenticatedRequest } from "./authMiddleware";

/**
 * Small in-memory limiter for guests (logged-in users are not limited).
 * Protects the heavy endpoints (image recognition, Stockfish) on Render Free.
 */
export function guestRateLimit(name: string, maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (req.user?.id) {
      next();
      return;
    }
    const now = Date.now();
    const key = req.ip || "unknown";
    const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);
    if (recent.length >= maxRequests) {
      const waitMinutes = Math.ceil((windowMs - (now - recent[0])) / 60_000);
      next(new AppError(
        `Khách đã dùng hết lượt ${name} (${maxRequests} lần / ${Math.round(windowMs / 60_000)} phút). Hãy thử lại sau ${waitMinutes} phút hoặc đăng nhập để dùng không giới hạn.`,
        429,
      ));
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [ip, times] of hits) if (!times.some((time) => now - time < windowMs)) hits.delete(ip);
    }
    next();
  };
}
