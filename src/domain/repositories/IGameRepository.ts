import { Analysis, Game, Move, Statistics } from "@prisma/client";

export type MoveWithAnalysis = Move & {
  analysis?: Analysis | null;
};

export interface GameWithMoves extends Game {
  moves: MoveWithAnalysis[];
  statistics?: Statistics | null;
}

export interface IGameRepository {
  findById(id: string): Promise<GameWithMoves | null>;
  findAllByUserId(
    userId: string,
    options?: { search?: string; limit?: number; offset?: number }
  ): Promise<{ games: GameWithMoves[]; total: number }>;
  createWithMoves(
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
  ): Promise<Game>;
  delete(id: string): Promise<Game>;
}
