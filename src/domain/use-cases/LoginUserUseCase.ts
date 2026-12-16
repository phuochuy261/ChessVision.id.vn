import { User } from "@prisma/client";
import { IUserRepository } from "../repositories/IUserRepository";
import { UnauthorizedError, BadRequestError } from "../errors/AppError";
import { verifyPassword } from "../../infrastructure/auth/password";
import { signToken } from "../../infrastructure/auth/jwt";

export class LoginUserUseCase {
  constructor(private userRepository: IUserRepository) {}

  async execute(input: {
    email: string;
    password: string;
  }): Promise<{ token: string; user: Omit<User, "passwordHash"> }> {
    // One field takes either the email or the login name.
    const login = input.email?.trim().toLowerCase();
    const password = input.password;

    if (!login || !password) {
      throw new BadRequestError("Vui lòng nhập email (hoặc tên đăng nhập) và mật khẩu");
    }

    const user = login.includes("@")
      ? await this.userRepository.findByEmail(login)
      : await this.userRepository.findByUsername(login);
    if (!user) {
      throw new UnauthorizedError("Tài khoản hoặc mật khẩu không đúng");
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedError("Tài khoản hoặc mật khẩu không đúng");
    }

    const token = signToken({ id: user.id, email: user.email });
    const { passwordHash: _, ...safe } = user;
    return { token, user: safe };
  }
}
