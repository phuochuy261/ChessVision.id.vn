import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

/**
 * Explains a move in plain Vietnamese. Well-known opening moves have hand-written notes
 * (keyed by the moves played so far); every other move is described from what it actually
 * does on the board: development, centre control, pins, threats, castling, recaptures…
 */

const PIECE: Record<PieceSymbol, string> = { p: 'tốt', n: 'mã', b: 'tượng', r: 'xe', q: 'hậu', k: 'vua' };
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const CENTER = ['d4', 'e4', 'd5', 'e5'];
const side = (color: Color) => (color === 'w' ? 'Trắng' : 'Đen');

/** Notes for the most common opening moves, keyed by the SAN moves up to and including the move. */
const BOOK_NOTES: Record<string, string> = {
  'e4': 'Nước mở phổ biến nhất: tốt chiếm trung tâm, mở đường cho hậu và tượng f1.',
  'd4': 'Tốt hậu chiếm trung tâm và được hậu bảo vệ ngay — thường dẫn tới cờ vị trí, chặt chẽ.',
  'c4': 'Khai cuộc Anh: kiểm soát ô d5 từ cánh, giữ linh hoạt cho tốt trung tâm.',
  'Nf3': 'Phát triển mã, kiểm soát d4 và e5, chưa vội lộ ý đồ tốt trung tâm.',
  'e4 e5': 'Đen đáp lại đối xứng, giành phần trung tâm của mình và mở đường cho quân.',
  'e4 c5': 'Phòng thủ Sicilia: tốt c tranh ô d4 từ cánh, tạo thế cờ mất cân bằng, nhiều cơ hội phản công.',
  'e4 e6': 'Phòng thủ Pháp: chuẩn bị ...d5 để thách thức tốt e4, chấp nhận tượng c8 hơi bí.',
  'e4 c6': 'Phòng thủ Caro-Kann: chuẩn bị ...d5 mà vẫn giữ đường ra cho tượng c8.',
  'e4 d5': 'Phòng thủ Scandinavia: phá trung tâm ngay, chấp nhận đưa hậu ra sớm sau exd5.',
  'e4 d6': 'Phòng thủ Pirc: chơi linh hoạt, để Trắng dựng trung tâm rồi tấn công nó sau.',
  'e4 g6': 'Phòng thủ Hiện đại: tượng sẽ lên g7, kiểm soát trung tâm từ xa.',
  'e4 Nf6': 'Phòng thủ Alekhine: mời tốt e4 tiến lên để rồi tấn công nó.',
  'd4 d5': 'Đen giữ thế cân bằng ở trung tâm, ngăn Trắng chơi e4 dễ dàng.',
  'd4 Nf6': 'Phát triển mã, ngăn e4 — cửa ngõ vào các phòng thủ Ấn Độ.',
  'e4 e5 Nf3': 'Phát triển mã và tấn công ngay tốt e5.',
  'e4 e5 Nf3 Nc6': 'Mã c6 bảo vệ tốt e5 và cũng hướng vào trung tâm.',
  'e4 e5 Nf3 Nf6': 'Phòng thủ Petrov: phản công tốt e4 thay vì bảo vệ e5.',
  'e4 e5 Nf3 d6': 'Phòng thủ Philidor: giữ e5 bằng tốt, chắc chắn nhưng hơi thụ động.',
  'e4 e5 Nf3 Nc6 Bb5': 'Khai cuộc Tây Ban Nha: tấn công mã c6 — quân đang giữ tốt e5.',
  'e4 e5 Nf3 Nc6 Bc4': 'Khai cuộc Ý: tượng nhắm vào điểm f7, chỉ được vua Đen bảo vệ.',
  'e4 e5 Nf3 Nc6 d4': 'Khai cuộc Scotland: mở trung tâm ngay để quân Trắng hoạt động tự do.',
  'e4 e5 Nf3 Nc6 Nc3': 'Bốn Mã: phát triển thêm mã, kiểm soát d5 và bảo vệ e4.',
  'e4 e5 Nf3 Nc6 d4 exd4': 'Đen ăn tốt — đổi tốt trung tâm là phản ứng tự nhiên nhất.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4': 'Mã ăn lại tốt và đứng vững ở trung tâm.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6': 'Phát triển mã và tấn công tốt e4 — buộc Trắng phải để ý trung tâm.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5': 'Tượng đè lên mã d4, tạo áp lực ngay lập tức.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6': 'Trắng đổi mã để phá cấu trúc tốt Đen (bxc6 làm tốt chập).',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6': 'Ăn lại về phía trung tâm; tốt chập nhưng cột b mở cho xe.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5': 'Tốt tiến lên đuổi mã f6 và chiếm không gian.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7': 'Hậu ghim tốt e5 vào hậu Trắng nên mã có thể đứng lại trung tâm.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2': 'Hậu Trắng chặn đường ghim và giữ tốt e5.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5': 'Mã nhảy vào ô d5 đẹp ở trung tâm.',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4': 'Tốt c đuổi mã d5 và chiếm thêm không gian.',
  'e4 e5 Nf3 Nc6 Bb5 a6': 'Hỏi tượng ngay: Trắng phải quyết định đổi quân hay lui về a4.',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4': 'Giữ áp lực lên mã c6 thay vì đổi quân.',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6': 'Phát triển mã, tấn công tốt e4.',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O': 'Nhập thành: đưa vua an toàn, xe chuẩn bị lên e1 giữ e4.',
  'e4 e5 Nf3 Nc6 Bb5 Nf6': 'Phòng thủ Berlin: phản công e4 thay vì đuổi tượng.',
  'e4 e5 Nf3 Nc6 Bc4 Bc5': 'Giuoco Piano: tượng Đen cũng nhắm vào điểm f2.',
  'e4 e5 Nf3 Nc6 Bc4 Nf6': 'Phòng thủ Hai Mã: phản công e4, chấp nhận cho Trắng chơi Ng5.',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3': 'Chuẩn bị d4 để dựng trung tâm tốt.',
  'e4 c5 Nf3': 'Phát triển mã, chuẩn bị d4 để mở thế cờ.',
  'e4 c5 Nf3 d6': 'Kiểm soát e5 và mở đường cho tượng c8.',
  'e4 c5 Nf3 Nc6': 'Phát triển mã, kiểm soát d4.',
  'e4 c5 Nf3 e6': 'Mở đường cho tượng f8, giữ ô d5 — linh hoạt.',
  'e4 c5 Nf3 d6 d4': 'Mở thế cờ: Trắng sẵn sàng đổi tốt d lấy tốt c.',
  'e4 c5 Nf3 d6 d4 cxd4': 'Đổi tốt cánh lấy tốt trung tâm — đặc trưng của Sicilia.',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4': 'Mã ăn lại và chiếm vị trí trung tâm.',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6': 'Tấn công tốt e4, buộc Trắng phát triển Nc3.',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3': 'Bảo vệ e4 và phát triển quân.',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6': 'Najdorf: chặn Nb5/Bb5, chuẩn bị ...e5 hoặc ...b5.',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6': 'Con Rồng: tượng sẽ lên g7 quét đường chéo dài.',
  'e4 e6 d4 d5': 'Thách thức tốt e4 ngay — ý tưởng cốt lõi của phòng thủ Pháp.',
  'e4 c6 d4 d5': 'Thách thức tốt e4, tốt c6 sẵn sàng ăn lại ở d5.',
  'd4 d5 c4': 'Gambit Hậu: mời Đen ăn tốt c4 để Trắng chiếm trung tâm.',
  'd4 d5 c4 e6': 'Gambit Hậu từ chối: giữ tốt d5 vững chắc.',
  'd4 d5 c4 c6': 'Phòng thủ Slav: giữ d5 mà không chặn tượng c8.',
  'd4 d5 c4 dxc4': 'Gambit Hậu chấp nhận: Đen nhận tốt nhưng sẽ trả lại để phát triển nhanh.',
  'd4 Nf6 c4': 'Chiếm thêm không gian, chuẩn bị Nc3 và e4.',
  'd4 Nf6 c4 g6': 'Ấn Độ cổ (KID): để Trắng dựng trung tâm rồi phản công bằng ...e5.',
  'd4 Nf6 c4 e6': 'Chuẩn bị ...Bb4 (Nimzo) hoặc ...d5 — rất linh hoạt.',
};

export interface MoveExplanation {
  /** One or two sentences about the move. */
  text: string;
  /** True when the note was written for this exact opening move. */
  fromBook: boolean;
}

export function explainMove(history: string[], index: number): MoveExplanation {
  const key = history.slice(0, index + 1).join(' ');
  if (BOOK_NOTES[key]) return { text: BOOK_NOTES[key], fromBook: true };
  const chess = new Chess();
  let previous: Move | null = null;
  for (let i = 0; i < index; i++) previous = chess.move(history[i]);
  const before = new Chess(chess.fen());
  const move = chess.move(history[index]);
  return { text: describe(move, before, chess, previous), fromBook: false };
}

/** Explain a move given as from/to on a position (moves outside the book). */
export function explainFreeMove(fenBefore: string, move: Move, previous: Move | null): string {
  const before = new Chess(fenBefore);
  const after = new Chess(fenBefore);
  after.move({ from: move.from, to: move.to, promotion: move.promotion });
  return describe(move, before, after, previous);
}

function describe(move: Move, before: Chess, after: Chess, previous: Move | null): string {
  const parts: string[] = [];
  const who = side(move.color);
  const piece = PIECE[move.piece];

  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    parts.push(`${who} nhập thành ${move.isKingsideCastle() ? 'cánh Vua' : 'cánh Hậu'}: đưa vua vào chỗ an toàn và đưa xe vào trận.`);
  } else if (move.captured) {
    const recapture = previous?.captured && previous.to === move.to;
    parts.push(recapture
      ? `${who} ăn lại ${PIECE[move.captured]} ở ${move.to}, giữ cân bằng quân.`
      : `${who} dùng ${piece} ăn ${PIECE[move.captured]} ở ${move.to}.`);
  } else if (move.piece === 'p') {
    parts.push(pawnIdea(move));
  } else if (move.piece === 'k') {
    parts.push(`Vua ${who} di chuyển sang ${move.to}${before.inCheck() ? ' để thoát chiếu' : ''}.`);
  } else {
    const home = move.color === 'w' ? '1' : '8';
    const developing = move.from[1] === home && (move.piece === 'n' || move.piece === 'b');
    const controls = centreControl(after, move.to as Square, move.color);
    if (developing) parts.push(`Phát triển ${piece} lên ${move.to}${controls.length ? `, kiểm soát ${controls.join(', ')}` : ''}.`);
    else if (move.piece === 'q' && after.history().length < 16) parts.push(`Hậu ra ${move.to}. Đưa hậu ra sớm có thể bị quân nhỏ đối phương đuổi, nên cần có mục đích rõ.`);
    else if (move.piece === 'r') parts.push(rookIdea(after, move));
    else parts.push(`${who} đưa ${piece} sang ${move.to}${controls.length ? `, nhắm vào ${controls.join(', ')}` : ''}.`);
  }

  if (move.promotion) parts.push(`Tốt phong cấp thành ${PIECE[move.promotion]}!`);
  if (after.isCheckmate()) parts.push('Chiếu hết!');
  else if (after.inCheck()) parts.push('Nước này chiếu vua, buộc đối phương phải phản ứng ngay.');

  const pin = pinCreated(after, move);
  if (pin) parts.push(pin);
  const threat = threatAfter(after, move);
  if (threat) parts.push(threat);
  if (move.piece !== 'p' && move.piece !== 'k' && !move.captured && isHanging(after, move.to as Square)) {
    parts.push(`Chú ý: ${piece} ở ${move.to} đang không được bảo vệ.`);
  }
  return parts.join(' ');
}

function pawnIdea(move: Move): string {
  const who = side(move.color);
  const file = move.to[0];
  const twoStep = Math.abs(Number(move.to[1]) - Number(move.from[1])) === 2;
  if (CENTER.includes(move.to)) return `${who} đưa tốt vào trung tâm (${move.to}), giành không gian và mở đường cho quân.`;
  if ((file === 'g' || file === 'b') && (move.to[1] === '3' || move.to[1] === '6')) return `Chuẩn bị đưa tượng lên đường chéo dài (fianchetto) từ ${file}${move.color === 'w' ? '2' : '7'}.`;
  if (file === 'c') return `Tốt c tranh giành ô ${move.color === 'w' ? 'd5' : 'd4'} từ cánh, hỗ trợ trung tâm.`;
  if (file === 'f') return `Tốt f tranh ô ${move.color === 'w' ? 'e5' : 'e4'} và có thể mở cột f cho xe, nhưng làm vua bớt kín.`;
  if ((file === 'h' || file === 'a') && !twoStep) return `Nước phòng ngừa: không cho quân đối phương nhảy vào ô ${file === 'h' ? 'g' : 'b'}${move.color === 'w' ? '4' : '5'}.`;
  if (file === 'a' || file === 'b' || file === 'h' || file === 'g') return `Tốt cánh tiến lên để chiếm không gian và chuẩn bị tấn công ở cánh ${'abc'.includes(file) ? 'Hậu' : 'Vua'}.`;
  return `${who} tiến tốt lên ${move.to}, mở thêm đường cho quân phía sau.`;
}

function rookIdea(after: Chess, move: Move): string {
  const file = move.to[0];
  let own = 0;
  let theirs = 0;
  for (let rank = 1; rank <= 8; rank++) {
    const piece = after.get(`${file}${rank}` as Square);
    if (piece?.type === 'p') { if (piece.color === move.color) own++; else theirs++; }
  }
  if (!own && !theirs) return `Xe chiếm cột ${file} mở — xe mạnh nhất trên cột không có tốt.`;
  if (!own) return `Xe đặt lên cột ${file} nửa mở, gây áp lực lên tốt đối phương.`;
  return `Xe sang ${move.to} để hỗ trợ ${move.to[1] === (move.color === 'w' ? '1' : '8') ? 'trung tâm và kết nối hai xe' : 'các quân khác'}.`;
}

function centreControl(after: Chess, from: Square, color: Color): string[] {
  return CENTER.filter((square) => square !== from && attacks(after, from, square as Square, color));
}

/** Does the piece on `from` attack `target`? (Looks at the position with that side to move.) */
function attacks(position: Chess, from: Square, target: Square, color: Color): boolean {
  return position.attackers(target, color).includes(from);
}

function pinCreated(after: Chess, move: Move): string | null {
  if (!['b', 'r', 'q'].includes(move.piece)) return null;
  const enemy: Color = move.color === 'w' ? 'b' : 'w';
  const [fx, fy] = [move.to.charCodeAt(0) - 97, Number(move.to[1]) - 1];
  const dirs = move.piece === 'b' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]]
    : move.piece === 'r' ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
      : [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dy] of dirs) {
    let x = fx + dx; let y = fy + dy;
    let first: { square: string; type: PieceSymbol } | null = null;
    while (x >= 0 && x < 8 && y >= 0 && y < 8) {
      const square = `${String.fromCharCode(97 + x)}${y + 1}`;
      const piece = after.get(square as Square);
      if (piece) {
        if (piece.color !== enemy) break;
        if (!first) first = { square, type: piece.type };
        else {
          if (VALUE[piece.type] > VALUE[first.type]) {
            return `${PIECE[move.piece][0].toUpperCase()}${PIECE[move.piece].slice(1)} ghim ${PIECE[first.type]} ${first.square} vào ${PIECE[piece.type]} phía sau.`;
          }
          break;
        }
      }
      x += dx; y += dy;
    }
  }
  return null;
}

function threatAfter(after: Chess, move: Move): string | null {
  if (move.piece === 'k') return null;
  const enemy: Color = move.color === 'w' ? 'b' : 'w';
  const targets: string[] = [];
  for (const row of after.board()) for (const cell of row) {
    if (!cell || cell.color !== enemy || cell.type === 'k') continue;
    if (!after.attackers(cell.square, move.color).includes(move.to as Square)) continue;
    const defended = after.attackers(cell.square, enemy).length > 0;
    if (VALUE[cell.type] > VALUE[move.piece] || !defended) targets.push(`${PIECE[cell.type]} ${cell.square}`);
  }
  if (!targets.length) return null;
  return `Đồng thời đe dọa ${targets.slice(0, 2).join(' và ')}.`;
}

function isHanging(after: Chess, square: Square): boolean {
  const piece = after.get(square);
  if (!piece) return false;
  const enemy: Color = piece.color === 'w' ? 'b' : 'w';
  return after.attackers(square, enemy).length > 0 && after.attackers(square, piece.color).length === 0;
}
