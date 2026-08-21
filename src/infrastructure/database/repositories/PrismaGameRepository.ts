import { Game } from "@prisma/client";
import { IGameRepository, GameWithMoves } from "../../../domain/repositories/IGameRepository";
import { prisma } from "../prisma";

export class PrismaGameRepository implements IGameRepository {
  async findById(id: string): Promise<GameWithMoves | null> {
    return prisma.game.findUnique({
      where: { id },
      include: {
        moves: {
          orderBy: {
            ply: "asc",
          },
          include: {
            analysis: true,
          },
        },
        statistics: true,
      },
    }) as Promise<GameWithMoves | null>;
  }

  async findAllByUserId(
    userId: string,
    options?: { search?: string; limit?: number; offset?: number }
  ): Promise<{ games: GameWithMoves[]; total: number }> {
    const { search, limit = 10, offset = 0 } = options || {};

    const where: any = { userId };

    if (search) {
      // SQLite does not support mode: "insensitive"; contains is case-sensitive on SQLite.
      where.OR = [
        { white: { contains: search } },
        { black: { contains: search } },
        { event: { contains: search } },
        { site: { contains: search } },
      ];
    }

    const [games, total] = await Promise.all([
      prisma.game.findMany({
        where,
        include: {
          moves: {
            orderBy: {
              ply: "asc",
            },
          },
          statistics: true,
        },
        orderBy: {
          createdAt: "desc",
        },
        take: limit,
        skip: offset,
      }),
      prisma.game.count({ where }),
    ]);

    return { games: games as GameWithMoves[], total };
  }

  async createWithMoves(
    gameData: {
      userId?: string;
      event?: string;
      site?: string;
      date?: string;
      white: string;
      black: string;
      whiteElo?: number;
      blackElo?: number;
      result: string;
      engineSource?: string;
      pgnText: string;
    },
    movesData: Array<{
      moveNumber: number;
      ply: number;
      notation: string;
      fenBefore: string;
      fenAfter: string;
      color: string;
    }>
  ): Promise<Game> {
    return prisma.game.create({
      data: {
        ...gameData,
        moves: {
          create: movesData,
        },
      },
    });
  }

  async delete(id: string): Promise<Game> {
    return prisma.game.delete({
      where: { id },
    });
  }
}
