import { Statistics } from "@prisma/client";

export interface StatisticsCreateInput {
  gameId: string;
  totalMoves: number;
  blunderCount: number;
  mistakeCount: number;
  inaccuracyCount: number;
  bestCount: number;
  excellentCount: number;
  goodCount: number;
  bookCount: number;
  accuracy: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  avgCentipawnLoss: number;
  whiteAvgCentipawnLoss: number;
  blackAvgCentipawnLoss: number;
}

export interface IStatisticsRepository {
  findByGameId(gameId: string): Promise<Statistics | null>;
  create(data: StatisticsCreateInput): Promise<Statistics>;
  upsert(
    gameId: string,
    data: Omit<Statistics, "id" | "gameId" | "createdAt" | "updatedAt">
  ): Promise<Statistics>;
}
