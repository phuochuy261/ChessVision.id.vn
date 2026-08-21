import { IGameRepository, GameWithMoves } from "../repositories/IGameRepository";
import { NotFoundError } from "../errors/AppError";

export class GetGameDetailsUseCase {
  constructor(private gameRepository: IGameRepository) {}

  async execute(id: string, userId: string): Promise<GameWithMoves> {
    const game = await this.gameRepository.findById(id);

    if (!game) {
      throw new NotFoundError("Không tìm thấy ván đấu yêu cầu");
    }

    // Đảm bảo người dùng chỉ được xem ván đấu của chính mình (nếu ván đấu có liên kết với tài khoản)
    if (game.userId && game.userId !== userId) {
      throw new NotFoundError("Bạn không có quyền xem ván đấu này");
    }

    return game;
  }
}
