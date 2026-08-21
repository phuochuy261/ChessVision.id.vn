import type { CSSProperties } from 'react';
import { Chess } from 'chess.js';
import type { Arrow } from 'react-chessboard';
import type { AnalysisData, MoveData } from './api';
import { lookupOpening } from './openingBook';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function formatEvalText(analysis?: AnalysisData | null): string {
  if (!analysis) return '0.0';
  if (analysis.evalType === 'mate') {
    return analysis.evalScore > 0 ? `M${analysis.evalScore}` : `-M${Math.abs(analysis.evalScore)}`;
  }
  const cp = analysis.evalScore / 100;
  return `${cp > 0 ? '+' : ''}${cp.toFixed(2)}`;
}

/** White advantage 0–100 for eval bar (Chess.com style). */
export function evalToBarPercent(analysis?: AnalysisData | null): number {
  if (!analysis) return 50;
  if (analysis.evalType === 'mate') {
    return analysis.evalScore > 0 ? 97 : 3;
  }
  // Map centipawns through a soft sigmoid so ±4 pawns ~ extreme
  const cp = analysis.evalScore;
  const p = 1 / (1 + Math.exp(-cp / 280));
  return Math.max(3, Math.min(97, p * 100));
}

export function qualityMeta(q?: string): {
  label: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  dot: string;
  arrowColor: string;
} {
  switch (q) {
    case 'Book':
      return {
        label: '📘 Book (Lý thuyết)',
        textClass: 'text-sky-300',
        bgClass: 'bg-sky-500/15',
        borderClass: 'border-sky-400/40',
        dot: '#38bdf8',
        arrowColor: '#38bdf8',
      };
    case 'Brilliant':
      return {
        label: '🟢!! Brilliant (Thiên tài)',
        textClass: 'text-cyan-300',
        bgClass: 'bg-cyan-500/15',
        borderClass: 'border-cyan-400/40',
        dot: '#26c2a3',
        arrowColor: '#26c2a3',
      };
    case 'Great':
      return {
        label: '🔵! Great Move (Tuyệt vời)',
        textClass: 'text-blue-300',
        bgClass: 'bg-blue-500/15',
        borderClass: 'border-blue-400/40',
        dot: '#3b82f6',
        arrowColor: '#3b82f6',
      };
    case 'Best':
      return {
        label: '⭐️ Best Move (Tốt nhất)',
        textClass: 'text-emerald-300',
        bgClass: 'bg-emerald-500/15',
        borderClass: 'border-emerald-500/30',
        dot: '#95bb4a',
        arrowColor: '#95bb4a',
      };
    case 'Excellent':
      return {
        label: '🟢 Excellent (Xuất sắc)',
        textClass: 'text-emerald-400',
        bgClass: 'bg-emerald-500/15',
        borderClass: 'border-emerald-500/30',
        dot: '#95bb4a',
        arrowColor: '#95bb4a',
      };
    case 'Good':
      return {
        label: '🟢 Good (Tốt)',
        textClass: 'text-lime-300',
        bgClass: 'bg-lime-500/15',
        borderClass: 'border-lime-500/30',
        dot: '#b4c45a',
        arrowColor: '#b4c45a',
      };
    case 'Miss':
      return {
        label: 'Miss (Bỏ lỡ cơ hội)',
        textClass: 'text-yellow-300',
        bgClass: 'bg-yellow-500/15',
        borderClass: 'border-yellow-500/30',
        dot: '#f6c431',
        arrowColor: '#f6c431',
      };
    case 'Inaccuracy':
      return {
        label: '🟡? Inaccuracy (Thiếu chính xác)',
        textClass: 'text-yellow-300',
        bgClass: 'bg-yellow-500/15',
        borderClass: 'border-yellow-500/30',
        dot: '#f6c431',
        arrowColor: '#f6c431',
      };
    case 'Mistake':
      return {
        label: '🟠?! Mistake (Sai lầm)',
        textClass: 'text-orange-400',
        bgClass: 'bg-orange-500/15',
        borderClass: 'border-orange-500/30',
        dot: '#e58f2a',
        arrowColor: '#e58f2a',
      };
    case 'Blunder':
      return {
        label: '🔴?? Blunder (Sai lầm nghiêm trọng)',
        textClass: 'text-red-400',
        bgClass: 'bg-red-500/15',
        borderClass: 'border-red-500/30',
        dot: '#ca3431',
        arrowColor: '#ca3431',
      };
    default:
      return {
        label: '—',
        textClass: 'text-gray-300',
        bgClass: 'bg-white/5',
        borderClass: 'border-border-dark',
        dot: '#9ca3af',
        arrowColor: '#81b64c',
      };
  }
}

function parseUci(uci: string): { from: string; to: string } | null {
  if (!uci || uci.length < 4) return null;
  return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

function sanToSquares(fen: string, san: string): { from: string; to: string } | null {
  try {
    const chess = new Chess(fen);
    const move = chess.move(san);
    if (!move) return null;
    return { from: move.from, to: move.to };
  } catch {
    return null;
  }
}

/**
 * Chess.com-style arrows:
 * - green: engine best move (when different from played)
 * - colored: played move when not best
 */
export function buildAnalysisArrows(
  move: MoveData | null | undefined,
  mode: 'played' | 'best' = 'played'
): Arrow[] {
  if (!move?.analysis) return [];

  const arrows: Arrow[] = [];
  const quality = move.analysis.moveQuality;
  const meta = qualityMeta(quality);
  const isBest =
    quality === 'Brilliant' || quality === 'Great' || quality === 'Best' ||
    quality === 'Excellent' || quality === 'Book';

  // Played move arrow (from → to of the actual move)
  try {
    const chess = new Chess(move.fenBefore);
    const played = chess.move(move.notation);
    if (played) {
      // Always show played move; green if best-ish, warning color otherwise
      if (mode === 'played') {
        arrows.push({
          startSquare: played.from,
          endSquare: played.to,
          color: isBest ? '#81b64c' : meta.arrowColor,
        });
      }
    }
  } catch {
    // ignore
  }

  // Best move suggestion arrow when player missed it
  const bestUci = move.analysis.bestMoveUci || '';
  let bestSquares = parseUci(bestUci);
  if (!bestSquares && move.analysis.bestMove) {
    bestSquares = sanToSquares(move.fenBefore, move.analysis.bestMove);
  }

  if (bestSquares && mode === 'best') {
    const played = arrows[0];
    const sameAsPlayed =
      played &&
      played.startSquare === bestSquares.from &&
      played.endSquare === bestSquares.to;

    if (!sameAsPlayed) {
      arrows.push({
        startSquare: bestSquares.from,
        endSquare: bestSquares.to,
        color: '#3b82f6', // blue = engine suggestion
      });
    }
  }

  return arrows;
}

export function explainMove(move: MoveData): { title: string; body: string; best: string } {
  const quality = move.analysis?.moveQuality;
  const best = move.analysis?.bestMove || move.analysis?.suggestionMove || 'nước engine đề xuất';
  if (quality === 'Brilliant') {
    return {
      title: 'Vì sao đây là nước Thiên tài?',
      body: `${move.notation} là nước Thiên tài vì chủ động đặt một quân có giá trị vào khả năng bị bắt, nhưng Stockfish vẫn xem đây là lựa chọn tốt nhất. Chuỗi nước bên dưới sẽ chỉ ra lợi thế chiến thuật nhận lại sau sự hy sinh.`,
      best,
    };
  }
  if (quality === 'Blunder') {
    return {
      title: 'Vì sao đây là nước sai lầm ngớ ngẩn?',
      body: `${move.notation} làm mất hơn hai tốt đánh giá so với ${best}. Hãy đi tiếp chuỗi nước trừng phạt của Stockfish để nhìn thấy hậu quả rõ ràng trên bàn cờ.`,
      best,
    };
  }
  if (quality === 'Mistake') {
    return {
      title: 'Vì sao đây là Sai lầm?',
      body: `${move.notation} làm mất từ một đến hai tốt đánh giá so với ${best}. Đi tiếp chuỗi Stockfish để thấy đối thủ khai thác điểm yếu vừa xuất hiện.`,
      best,
    };
  }
  if (quality === 'Miss') {
    return {
      title: 'Bỏ lỡ điều gì?',
      body: `${move.notation} đã bỏ qua cơ hội chiến thuật mà Stockfish tìm thấy trước nước đi. Hãy bấm Đi tiếp để xem biến tốt nhất và thấy cơ hội đó đáng giá như thế nào.`,
      best,
    };
  }
  return {
    title: `Vì sao nước này được xếp loại ${quality || 'này'}?`,
    body: `${move.notation} được so sánh với lựa chọn tốt nhất của Stockfish tại cùng vị trí.`,
    best,
  };
}

export function parseEngineLine(value?: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function detectOpening(moves: MoveData[]): string {
  const opening = lookupOpening(moves.map((move) => move.notation));
  if (opening) return `${opening.eco} · ${opening.name}`;
  return 'Ngoài thư viện khai cuộc';
  /* Legacy fallback retained below for reference; the structured book above is authoritative. */
  const san = moves.slice(0, 8).map((move) => move.notation.replace(/[!?+#]+$/g, ''));
  const starts = (prefix: string[]) => prefix.every((move, index) => san[index] === move);
  if (starts(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])) return 'Ruy Lopez (Tây Ban Nha)';
  if (starts(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])) return 'Italian Game (Ý)';
  if (starts(['e4', 'c5'])) return 'Sicilian Defense';
  if (starts(['e4', 'e6'])) return 'French Defense';
  if (starts(['e4', 'c6'])) return 'Caro-Kann Defense';
  if (starts(['d4', 'd5', 'c4'])) return "Queen's Gambit";
  if (starts(['d4', 'Nf6', 'c4', 'g6'])) return "King's Indian Defense";
  if (starts(['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'])) return 'Nimzo-Indian Defense';
  if (starts(['d4', 'Nf6', 'c4', 'e5'])) return 'Budapest Gambit';
  if (san[0] === 'c4') return 'English Opening';
  if (san[0] === 'Nf3') return 'Réti Opening';
  if (san[0] === 'd4') return 'Queen Pawn Opening';
  if (san[0] === 'e4') return 'King Pawn Opening';
  return 'Chưa xác định';
}

export function buildVariationState(
  startFen: string,
  line: string[],
  step: number
): { fen: string; nextArrow: Arrow[]; sanMoves: string[] } {
  const chess = new Chess(startFen);
  const sanMoves: string[] = [];
  for (let index = 0; index < Math.min(step, line.length); index += 1) {
    const uci = line[index];
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    if (!move) break;
    sanMoves.push(move.san);
  }

  const next = line[step];
  const nextArrow = next && next.length >= 4
    ? [{ startSquare: next.slice(0, 2), endSquare: next.slice(2, 4), color: '#3b82f6' } as Arrow]
    : [];
  return { fen: chess.fen(), nextArrow, sanMoves };
}

export function squareStylesForMove(move: MoveData | null | undefined): Record<string, CSSProperties> {
  if (!move) return {};
  try {
    const chess = new Chess(move.fenBefore);
    const played = chess.move(move.notation);
    if (!played) return {};
    const meta = qualityMeta(move.analysis?.moveQuality);
    const highlight =
      move.analysis?.moveQuality === 'Blunder' || move.analysis?.moveQuality === 'Mistake'
        ? meta.dot
        : '#f6f669';
    return {
      [played.from]: { backgroundColor: `${highlight}66` },
      [played.to]: { backgroundColor: `${highlight}99` },
    };
  } catch {
    return {};
  }
}
