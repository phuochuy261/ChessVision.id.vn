import { Analysis } from "@prisma/client";
import {
  AnalysisCreateInput,
  IAnalysisRepository,
} from "../../../domain/repositories/IAnalysisRepository";
import { prisma } from "../prisma";

export class PrismaAnalysisRepository implements IAnalysisRepository {
  async findByMoveId(moveId: string): Promise<Analysis | null> {
    return prisma.analysis.findUnique({
      where: { moveId },
    });
  }

  async create(data: AnalysisCreateInput): Promise<Analysis> {
    return prisma.analysis.create({
      data,
    });
  }

  async createMany(data: AnalysisCreateInput[]): Promise<{ count: number }> {
    return prisma.analysis.createMany({
      data,
    });
  }
}
