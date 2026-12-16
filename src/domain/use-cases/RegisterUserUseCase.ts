import { User } from "@prisma/client";
import { IUserRepository } from "../repositories/IUserRepository";
import { BadRequestError } from "../errors/AppError";
import { hashPassword } from "../../infrastructure/auth/password";
import { normalizeUsername, usernameProblem } from "../usernames";

export class RegisterUserUseCase {
  constructor(private userRepository: IUserRepository) {}

  async execute(input: {
    email: string;
    password: string;
    name: string;
    username?: string;
  }): Promise<Omit<User, "passwordHash">> {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const password = input.password;
    const username = normalizeUsername(input.username);

    if (!email || !name || !password || !username) {
      throw new BadRequestError("Vui lòng nhập đầy đủ thông tin đăng ký");
    }
    if (password.length < 6) {
      throw new BadRequestError("Mật khẩu phải có ít nhất 6 ký tự");
    }

    const problem = usernameProblem(username);
    if (problem) {
      throw new BadRequestError(problem);
    }

    const existing = await this.userRepository.findByEmail(email);
    if (existing) {
      throw new BadRequestError("Email đã được sử dụng");
    }
    if (await this.userRepository.findByUsername(username)) {
      throw new BadRequestError("Tên đăng nhập đã có người dùng");
    }

    const passwordHash = await hashPassword(password);
    const user = await this.userRepository.create({ email, passwordHash, name, username });

    const { passwordHash: _, ...safe } = user;
    return safe;
  }
}
