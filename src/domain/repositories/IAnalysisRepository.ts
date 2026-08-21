import { Analysis } from "@prisma/client";

export interface AnalysisCreateInput {
  moveId: string;
  evalType: string;
  evalScore: number;
  bestMove: string;
  bestMoveUci?: string;
  depth: number;
  moveQuality: string;
  suggestionMove?: string;
  evalBeforeType?: string;
  evalBeforeScore?: number;
  bestLineUci?: string;
  punishmentLineUci?: string;
  classificationReason?: string;
  winChanceBefore?: number;
  winChanceAfter?: number;
}

export interface IAnalysisRepository {
  findByMoveId(moveId: string): Promise<Analysis | null>;
  create(data: AnalysisCreateInput): Promise<Analysis>;
  createMany(data: AnalysisCreateInput[]): Promise<{ count: number }>;
}
