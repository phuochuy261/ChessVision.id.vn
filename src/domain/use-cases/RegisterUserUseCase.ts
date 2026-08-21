import { User } from "@prisma/client";
import { IUserRepository } from "../repositories/IUserRepository";
import { BadRequestError } from "../errors/AppError";
import { hashPassword } from "../../infrastructure/auth/password";

export class RegisterUserUseCase {
  constructor(private userRepository: IUserRepository) {}

  async execute(input: {
    email: string;
    password: string;
    name: string;
  }): Promise<Omit<User, "passwordHash">> {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const password = input.password;

    if (!email || !name || !password) {
      throw new BadRequestError("Vui lòng nhập đầy đủ thông tin đăng ký");
    }
    if (password.length < 6) {
      throw new BadRequestError("Mật khẩu phải có ít nhất 6 ký tự");
    }

    const existing = await this.userRepository.findByEmail(email);
    if (existing) {
      throw new BadRequestError("Email đã được sử dụng");
    }

    const passwordHash = await hashPassword(password);
    const user = await this.userRepository.create({ email, passwordHash, name });

    const { passwordHash: _, ...safe } = user;
    return safe;
  }
}
