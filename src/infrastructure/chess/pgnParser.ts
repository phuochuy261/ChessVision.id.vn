import { Chess } from "chess.js";
import { BadRequestError } from "../../domain/errors/AppError";

export interface ParsedMove {
  moveNumber: number;
  ply: number;
  notation: string;
  fenBefore: string;
  fenAfter: string;
  color: string;
  uci: string;
}

export interface ParsedGame {
  event?: string;
  site?: string;
  date?: string;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: string;
  pgnText: string;
  moves: ParsedMove[];
}

/**
 * Trích xuất ván đấu đầu tiên từ file PGN có thể chứa nhiều ván.
 * Mỗi ván cách nhau bằng 1 dòng trống hoặc bắt đầu bằng tag [Event ...] mới.
 */
function extractFirstGame(raw: string): string {
  // Chuẩn hóa: xóa BOM (\uFEFF), CRLF → LF, khoảng trắng thừa
  const text = raw
    .replace(/^\uFEFF/, "")        // BOM UTF-8
    .replace(/\r\n/g, "\n")        // Windows CRLF
    .replace(/\r/g, "\n")          // Old Mac CR
    .trim();

  // Tách thành nhiều đoạn (mỗi ván cách nhau bằng >=2 dòng trống)
  const blocks = text.split(/\n{2,}/);

  // Ghép các block lại thành ván đầu tiên hoàn chỉnh:
  // 1 ván PGN = phần header ([Tag ...]) + phần nước đi (1. e4 ...)
  const headerBlocks: string[] = [];
  let moveBlock = "";

  for (const block of blocks) {
    const trimBlock = block.trim();
    if (!trimBlock) continue;

    if (trimBlock.startsWith("[")) {
      // Nếu đã có moveBlock thì đây là ván đấu thứ 2 → dừng
      if (moveBlock) break;
      headerBlocks.push(trimBlock);
    } else {
      // Block nước đi
      if (moveBlock) break; // Đã có moveBlock → ván thứ 2
      moveBlock = trimBlock;
      // Sau khi lấy moveBlock, kiểm tra xem block tiếp theo có phải header mới không
    }
  }

  const parts = [...headerBlocks];
  if (moveBlock) parts.push(moveBlock);
  return parts.join("\n\n");
}

export function parsePgn(pgnText: string): ParsedGame {
  if (!pgnText?.trim()) {
    throw new BadRequestError("PGN không được để trống");
  }

  const firstGame = extractFirstGame(pgnText);
  if (!firstGame) {
    throw new BadRequestError("Không tìm thấy nội dung PGN hợp lệ trong tệp");
  }

  const chess = new Chess();
  try {
    chess.loadPgn(firstGame, { strict: false });
  } catch (e) {
    // Thử lần 2 với chỉ phần nước đi (bỏ header) nếu header bị lỗi
    try {
      const movesOnly = firstGame.replace(/^\[.*?\]\s*/gms, "").trim();
      chess.loadPgn(movesOnly, { strict: false });
    } catch {
      throw new BadRequestError(
        "Không thể đọc PGN. Vui lòng kiểm tra định dạng tệp. Lỗi: " +
        (e instanceof Error ? e.message : String(e))
      );
    }
  }

  const headers = chess.getHeaders();
  const history = chess.history({ verbose: true });

  if (history.length === 0) {
    throw new BadRequestError("PGN không chứa nước đi hợp lệ. Vui lòng kiểm tra lại nội dung file.");
  }

  const moves: ParsedMove[] = history.map((move, index) => {
    const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
    const moveNumber = Math.floor(index / 2) + 1;
    return {
      moveNumber,
      ply: index + 1,
      notation: move.san,
      fenBefore: move.before,
      fenAfter: move.after,
      color: move.color,
      uci,
    };
  });

  const rawWhiteElo = headers.WhiteElo || headers.WElo || headers.WhiteRating;
  const rawBlackElo = headers.BlackElo || headers.BElo || headers.BlackRating;
  const parsedWhiteElo = rawWhiteElo ? parseInt(rawWhiteElo, 10) : undefined;
  const parsedBlackElo = rawBlackElo ? parseInt(rawBlackElo, 10) : undefined;
  const whiteElo = parsedWhiteElo && !isNaN(parsedWhiteElo) ? parsedWhiteElo : undefined;
  const blackElo = parsedBlackElo && !isNaN(parsedBlackElo) ? parsedBlackElo : undefined;

  return {
    event: headers.Event || undefined,
    site: headers.Site || undefined,
    date: headers.Date || undefined,
    white: headers.White || "White",
    black: headers.Black || "Black",
    whiteElo,
    blackElo,
    result: headers.Result || "*",
    pgnText: firstGame,
    moves,
  };
}
