import { Request, Response, NextFunction } from "express";
import { verifyToken, JwtPayload } from "../../auth/jwt";
import { UnauthorizedError } from "../../../domain/errors/AppError";

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

export function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      throw new UnauthorizedError("Thiếu token xác thực");
    }

    const token = header.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError("Thiếu token xác thực");
    }

    req.user = verifyToken(token);
    next();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      next(err);
      return;
    }
    next(new UnauthorizedError("Token không hợp lệ hoặc đã hết hạn"));
  }
}
