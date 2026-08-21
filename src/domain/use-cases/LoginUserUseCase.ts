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
    const email = input.email?.trim().toLowerCase();
    const password = input.password;

    if (!email || !password) {
      throw new BadRequestError("Vui lòng nhập email và mật khẩu");
    }

    const user = await this.userRepository.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError("Email hoặc mật khẩu không đúng");
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedError("Email hoặc mật khẩu không đúng");
    }

    const token = signToken({ id: user.id, email: user.email });
    const { passwordHash: _, ...safe } = user;
    return { token, user: safe };
  }
}
