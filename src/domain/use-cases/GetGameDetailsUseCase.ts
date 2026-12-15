import { IGameRepository, GameWithMoves } from "../repositories/IGameRepository";
import { NotFoundError } from "../errors/AppError";

export class GetGameDetailsUseCase {
  constructor(private gameRepository: IGameRepository) {}

  async execute(id: string, userId?: string): Promise<GameWithMoves> {
    const game = await this.gameRepository.findById(id);

    if (!game) {
      throw new NotFoundError("Không tìm thấy ván đấu yêu cầu");
    }

    // Ván của tài khoản chỉ chủ sở hữu xem được; ván của khách (userId = null) mở bằng link chứa id.
    if (game.userId && game.userId !== userId) {
      throw new NotFoundError("Bạn không có quyền xem ván đấu này");
    }

    return game;
  }
}
