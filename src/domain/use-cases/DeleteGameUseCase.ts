import { IGameRepository } from "../repositories/IGameRepository";
import { NotFoundError } from "../errors/AppError";
import { Game } from "@prisma/client";

export class DeleteGameUseCase {
  constructor(private gameRepository: IGameRepository) {}

  async execute(id: string, userId: string): Promise<Game> {
    const game = await this.gameRepository.findById(id);

    if (!game) {
      throw new NotFoundError("Không tìm thấy ván đấu yêu cầu");
    }

    // Kiểm tra quyền sở hữu
    if (game.userId && game.userId !== userId) {
      throw new NotFoundError("Bạn không có quyền xóa ván đấu này");
    }

    return this.gameRepository.delete(id);
  }
}
