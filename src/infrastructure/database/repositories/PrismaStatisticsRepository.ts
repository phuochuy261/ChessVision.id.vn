import { Statistics } from "@prisma/client";
import {
  IStatisticsRepository,
  StatisticsCreateInput,
} from "../../../domain/repositories/IStatisticsRepository";
import { prisma } from "../prisma";

export class PrismaStatisticsRepository implements IStatisticsRepository {
  async findByGameId(gameId: string): Promise<Statistics | null> {
    return prisma.statistics.findUnique({
      where: { gameId },
    });
  }

  async create(data: StatisticsCreateInput): Promise<Statistics> {
    return prisma.statistics.create({
      data,
    });
  }

  async upsert(
    gameId: string,
    data: Omit<Statistics, "id" | "gameId" | "createdAt" | "updatedAt">
  ): Promise<Statistics> {
    return prisma.statistics.upsert({
      where: { gameId },
      update: data,
      create: {
        ...data,
        gameId,
      },
    });
  }
}
