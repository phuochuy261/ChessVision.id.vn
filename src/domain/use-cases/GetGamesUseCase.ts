import { IGameRepository, GameWithMoves } from "../repositories/IGameRepository";

export class GetGamesUseCase {
  constructor(private gameRepository: IGameRepository) {}

  async execute(
    userId: string,
    options?: { search?: string; limit?: number; offset?: number }
  ): Promise<{ games: GameWithMoves[]; total: number }> {
    return this.gameRepository.findAllByUserId(userId, options);
  }
}
