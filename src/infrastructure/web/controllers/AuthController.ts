import { Response, NextFunction } from "express";
import { isAdminEmail } from "../../auth/admin";
import { PrismaUserRepository } from "../../database/repositories/PrismaUserRepository";
import { RegisterUserUseCase } from "../../../domain/use-cases/RegisterUserUseCase";
import { LoginUserUseCase } from "../../../domain/use-cases/LoginUserUseCase";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { UnauthorizedError } from "../../../domain/errors/AppError";
import { signToken } from "../../auth/jwt";
import { prisma } from "../../database/prisma";
import { hashPassword, verifyPassword } from "../../auth/password";
import { BadRequestError } from "../../../domain/errors/AppError";
import crypto from "crypto";
import { normalizeUsername, usernameProblem } from "../../../domain/usernames";

const userRepository = new PrismaUserRepository();
const registerUserUseCase = new RegisterUserUseCase(userRepository);
const loginUserUseCase = new LoginUserUseCase(userRepository);

export class AuthController {
  /** Set or change the login name (accounts made before usernames existed). */
  async updateUsername(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const username = normalizeUsername(req.body?.username);
      const problem = usernameProblem(username);
      if (problem) throw new BadRequestError(problem);
      const taken = await userRepository.findByUsername(username);
      if (taken && taken.id !== req.user.id) throw new BadRequestError("Tên đăng nhập đã có người dùng");
      const user = await userRepository.update(req.user.id, { username });
      const { passwordHash: _, ...rest } = user;
      res.status(200).json({ status: "success", data: { user: { ...rest, isAdmin: isAdminEmail(user.email) } } });
    } catch (err) { next(err); }
  }

  async updateProfile(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const name = String(req.body?.name || "").trim();
      const avatarUrlValue = String(req.body?.avatarUrl || "").trim();
      if (name.length < 2 || name.length > 80) throw new BadRequestError("Tên phải có từ 2 đến 80 ký tự");
      if (avatarUrlValue.length > 500) throw new BadRequestError("Đường dẫn ảnh đại diện quá dài");
      const user = await userRepository.update(req.user.id, { name, avatarUrl: avatarUrlValue || null });
      const { passwordHash: _, ...rest } = user;
      const safe = { ...rest, isAdmin: isAdminEmail(user.email) };
      res.status(200).json({ status: "success", data: { user: safe } });
    } catch (err) { next(err); }
  }

  async changePassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.id) throw new UnauthorizedError();
      const currentPassword = String(req.body?.currentPassword || "");
      const newPassword = String(req.body?.newPassword || "");
      if (newPassword.length < 6) throw new BadRequestError("Mật khẩu mới phải có ít nhất 6 ký tự");
      if (currentPassword === newPassword) throw new BadRequestError("Mật khẩu mới phải khác mật khẩu hiện tại");
      const user = await userRepository.findById(req.user.id);
      if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
        throw new BadRequestError("Mật khẩu hiện tại không đúng");
      }
      await userRepository.update(user.id, { passwordHash: await hashPassword(newPassword) });
      await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
      res.status(200).json({ status: "success", message: "Đổi mật khẩu thành công" });
    } catch (err) { next(err); }
  }

  async forgotPassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const email = String(req.body?.email || "").trim().toLowerCase();
      if (!email) throw new BadRequestError("Vui lòng nhập email");
      const user = await userRepository.findByEmail(email);
      let developmentResetUrl: string | undefined;
      if (user) {
        const token = crypto.randomBytes(32).toString("hex");
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
        await prisma.$transaction([
          prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
          prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt } }),
        ]);
        developmentResetUrl = `${process.env.CLIENT_URL || "http://localhost:5173"}/reset-password?token=${token}`;
        if (process.env.NODE_ENV !== "production") console.log(`[Password reset] ${email}: ${developmentResetUrl}`);
      }
      res.status(200).json({
        status: "success",
        message: "Nếu email tồn tại, hướng dẫn đặt lại mật khẩu đã được tạo.",
        ...(process.env.NODE_ENV !== "production" && developmentResetUrl ? { data: { resetUrl: developmentResetUrl } } : {}),
      });
    } catch (err) { next(err); }
  }

  async resetPassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = String(req.body?.token || "");
      const password = String(req.body?.password || "");
      if (!token) throw new BadRequestError("Liên kết đặt lại mật khẩu không hợp lệ");
      if (password.length < 6) throw new BadRequestError("Mật khẩu mới phải có ít nhất 6 ký tự");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const resetToken = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!resetToken || resetToken.usedAt || resetToken.expiresAt <= new Date()) {
        throw new BadRequestError("Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn");
      }
      const passwordHash = await hashPassword(password);
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.passwordResetToken.updateMany({
          where: { id: resetToken.id, usedAt: null, expiresAt: { gt: new Date() } },
          data: { usedAt: new Date() },
        });
        if (claimed.count !== 1) throw new BadRequestError("Liên kết đặt lại mật khẩu đã được sử dụng");
        await tx.user.update({ where: { id: resetToken.userId }, data: { passwordHash } });
        await tx.passwordResetToken.deleteMany({ where: { userId: resetToken.userId, id: { not: resetToken.id } } });
      });
      res.status(200).json({ status: "success", message: "Mật khẩu đã được đặt lại thành công" });
    } catch (err) { next(err); }
  }

  async register(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password, name, username } = req.body;
      const user = await registerUserUseCase.execute({ email, password, name, username });
      const token = signToken({ id: user.id, email: user.email });

      res.status(201).json({
        status: "success",
        data: { user: { ...user, isAdmin: isAdminEmail(user.email) }, token },
      });
    } catch (err) {
      next(err);
    }
  }

  async login(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password } = req.body;
      const result = await loginUserUseCase.execute({ email, password });

      const loggedIn = result as { user?: { email?: string } };
      res.status(200).json({
        status: "success",
        data: loggedIn.user ? { ...result, user: { ...loggedIn.user, isAdmin: isAdminEmail(loggedIn.user.email) } } : result,
      });
    } catch (err) {
      next(err);
    }
  }

  async me(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.id) {
        throw new UnauthorizedError();
      }

      const user = await userRepository.findById(req.user.id);
      if (!user) {
        throw new UnauthorizedError("Tài khoản không tồn tại");
      }

      const { passwordHash: _, ...rest } = user;
      const safe = { ...rest, isAdmin: isAdminEmail(user.email) };
      res.status(200).json({
        status: "success",
        data: { user: safe },
      });
    } catch (err) {
      next(err);
    }
  }
}

export const authController = new AuthController();
