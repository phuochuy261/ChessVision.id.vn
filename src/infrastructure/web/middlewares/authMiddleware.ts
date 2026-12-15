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

/**
 * Like authMiddleware, but lets guests through: a valid token sets req.user,
 * no token leaves req.user undefined. An invalid/expired token is still rejected
 * so a logged-in user is never silently treated as a guest.
 */
export function optionalAuthMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header) {
    next();
    return;
  }
  authMiddleware(req, res, next);
}
