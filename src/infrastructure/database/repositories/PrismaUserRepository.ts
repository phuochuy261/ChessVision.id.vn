import { User } from "@prisma/client";
import { IUserRepository } from "../../../domain/repositories/IUserRepository";
import { prisma } from "../prisma";

export class PrismaUserRepository implements IUserRepository {
  async findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { id },
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { email },
    });
  }

  async findByUsername(username: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { username },
    });
  }

  async create(data: { email: string; passwordHash: string; name: string; username?: string; avatarUrl?: string }): Promise<User> {
    return prisma.user.create({
      data,
    });
  }

  async update(id: string, data: Partial<Omit<User, "id" | "createdAt" | "updatedAt">>): Promise<User> {
    return prisma.user.update({
      where: { id },
      data,
    });
  }
}
